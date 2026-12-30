(() => {
  "use strict";

  const canvas = document.getElementById("flight");
  const ctx = canvas.getContext("2d");
  const startButton = document.getElementById("start-button");
  const resetButton = document.getElementById("reset-button");
  const nextButton = document.getElementById("next-button");
  const playAgainButton = document.getElementById("play-again-button");
  const soundToggle = document.getElementById("sound-toggle");
  const cueReadout = document.getElementById("cue-readout");
  const missionStatus = document.getElementById("mission-status");
  const levelKicker = document.getElementById("level-kicker");
  const briefingTitle = document.getElementById("briefing-title");
  const briefingCopy = document.getElementById("briefing-copy");
  const pointerButtons = Array.from(document.querySelectorAll("[data-action]"));
  const motionPreference = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  let prefersReducedMotion = motionPreference ? motionPreference.matches : false;

  if (motionPreference) {
    const updateMotionPreference = (event) => {
      prefersReducedMotion = event.matches;
    };
    if (typeof motionPreference.addEventListener === "function") {
      motionPreference.addEventListener("change", updateMotionPreference);
    } else if (typeof motionPreference.addListener === "function") {
      motionPreference.addListener(updateMotionPreference);
    }
  }

  if (!ctx) {
    throw new Error("Highwater could not initialize its 2D canvas.");
  }

  const WIDTH = 960;
  const HEIGHT = 540;
  const HELI_HALF_WIDTH = 23;
  const HELI_BOTTOM_OFFSET = 15;
  const POINTER_HIT_EPSILON = 1e-6;
  const GRAVITY = 250;
  const PAD_WIDTH = 96;
  const MAX_LANDING_HORIZONTAL_SPEED = 82;
  const MAX_LANDING_VERTICAL_SPEED = 75;
  const TRAINING_MODE = true;
  const LEVEL_CONFIGS = {
    1: {
      title: "LEVEL 1 · UNTIMED RESCUE",
      kicker: "LEVEL 1 · UNTIMED RESCUE TRAINING",
      constraints: null,
      showFirstHint: true,
      briefing: "Untimed rescue: land gently at each marked bay, hold E to extract all 4 survivors, then return to the red base.",
      pads: [
        { x: 92, name: "BASE", type: "base", people: 0 },
        { x: 350, name: "RESCUE A", type: "rescue", people: 1 },
        { x: 604, name: "RESCUE B", type: "rescue", people: 2 },
        { x: 858, name: "RESCUE C", type: "rescue", people: 1 }
      ]
    },
    2: {
      title: "LEVEL 2 · DRIFTING DECKS",
      kicker: "LEVEL 2 · TIMED MOVING DECKS",
      constraints: {
        countdownSeconds: 42,
        challenger: {
          warningSeconds: 2.5,
          activeSeconds: 1.5,
          recoverySeconds: 4,
          windAcceleration: 105
        },
        movingTracks: [
          null,
          { amplitude: 38, speed: 1.05, phase: 0 },
          { amplitude: 46, speed: 0.82, phase: 2.1 },
          { amplitude: 34, speed: 1.18, phase: 4.2 }
        ]
      },
      showFirstHint: false,
      briefing: "Rescue all four survivors from shifting decks before the countdown expires. Watch for the gust warning, counter the active crosswind, and use recovery windows to land.",
      pads: [
        { x: 92, name: "BASE", type: "base", people: 0 },
        { x: 350, name: "RESCUE A", type: "rescue", people: 1 },
        { x: 604, name: "RESCUE B", type: "rescue", people: 2 },
        { x: 858, name: "RESCUE C", type: "rescue", people: 1 }
      ]
    }
  };

  function makeInteractiveObject(id, position, shape, state, remaining) {
    const resetValue = {
      position: { ...position },
      shape: { ...shape },
      state,
      remaining
    };
    return {
      id,
      position: { ...position },
      shape: { ...shape },
      state,
      remaining,
      resetValue
    };
  }

  let currentLevelNumber = 1;
  let currentLevel = LEVEL_CONFIGS[currentLevelNumber];
  const pads = currentLevel.pads.map((pad) => ({ ...pad }));
  const padVelocities = pads.map(() => 0);

  const heldActions = new Set();
  const actionSources = new Map();
  const KEY_ACTIONS = new Map([
    ["arrowleft", "left"], ["a", "left"],
    ["arrowright", "right"], ["d", "right"],
    ["arrowup", "lift"], ["w", "lift"],
    ["arrowdown", "descend"], ["s", "descend"],
    ["e", "extract"]
  ]);
  const landingObjects = pads.map((pad, index) => makeInteractiveObject(
    `landing-${pad.name.toLowerCase().replace(" ", "-")}`,
    { x: pad.x, y: groundAt(pad.x) },
    { type: "rectangle", width: PAD_WIDTH, height: 24 },
    index === 1 ? "selected" : "idle",
    0
  ));
  const survivorObjects = pads.map((pad, index) => makeInteractiveObject(
    `survivors-${pad.name.toLowerCase().replace(" ", "-")}`,
    { x: pad.x, y: groundAt(pad.x) - 18 },
    { type: "circle", radius: 28 },
    pad.people === 0 ? "completed" : index === 1 ? "selected" : "idle",
    pad.people
  ));
  function makeHelicopterObject() {
    const object = makeInteractiveObject(
      "rescue-helicopter",
      { x: pads[0].x, y: groundAt(pads[0].x) - HELI_BOTTOM_OFFSET },
      { type: "helicopter", width: 56, height: 30 },
      "idle",
      0
    );
    Object.defineProperties(object, {
      x: {
        enumerable: true,
        get() { return this.position.x; },
        set(value) { this.position.x = value; }
      },
      y: {
        enumerable: true,
        get() { return this.position.y; },
        set(value) { this.position.y = value; }
      }
    });
    Object.assign(object, { vx: 0, vy: 0, grounded: true, rotor: 0 });
    object.resetValue.motion = { vx: 0, vy: 0, grounded: true, rotor: 0 };
    return object;
  }
  let helicopter = makeHelicopterObject();
  const sceneObjects = [helicopter, ...landingObjects, ...survivorObjects];
  let state = "briefing";
  let rescued = 0;
  let missionElapsed = 0;
  let extractionProgress = 0;
  let activePad = pads[0];
  let waypointIndex = 1;
  let firstHintActive = false;
  let missionResult = null;
  let feedback = null;
  let message = "Click Start Rescue when ready";
  let previousTime = 0;
  let lastFrameTime = 0;
  let windPhase = 0;
  let particles = [];
  let levelClock = 0;
  let audioContext = null;
  let audioReady = false;
  let audioMuted = false;
  let audioUnavailable = false;
  let audioResumePending = false;
  let activeAudioNodes = new Set();
  let pendingAudioCues = [];
  let lastCueLabel = "READY";
  let lastCueDetail = "Audio starts after input";
  let lastChallengePhase = null;

  function updateCueReadout() {
    const soundState = audioMuted
      ? "MUTED"
      : audioUnavailable
        ? "AUDIO UNAVAILABLE"
        : audioReady
          ? "SOUND + VISUAL"
          : "VISUAL";
    cueReadout.textContent = `${soundState} · ${lastCueLabel} · ${lastCueDetail}`;
  }

  function announceCue(label, detail) {
    lastCueLabel = label;
    lastCueDetail = detail;
    updateCueReadout();
  }

  function refreshSoundToggle() {
    soundToggle.textContent = audioMuted ? "SOUND MUTED" : "SOUND ON";
    soundToggle.setAttribute("aria-pressed", String(!audioMuted));
  }

  function unlockAudioFromInput() {
    if (audioMuted || audioUnavailable || audioReady || audioResumePending) return;
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      audioUnavailable = true;
      announceCue("AUDIO UNAVAILABLE", "Visual cues remain active");
      return;
    }

    if (!audioContext) {
      try {
        audioContext = new AudioContextConstructor();
      } catch (error) {
        audioUnavailable = true;
        announceCue("AUDIO START FAILED", "Visual cues remain active");
        return;
      }
    }

    if (audioContext.state === "running") {
      audioReady = true;
      updateCueReadout();
      return;
    }

    audioResumePending = true;
    let resumeResult;
    try {
      resumeResult = audioContext.resume();
    } catch (error) {
      audioResumePending = false;
      announceCue("AUDIO BLOCKED", "Visual cues remain active");
      return;
    }
    Promise.resolve(resumeResult).then(() => {
      audioResumePending = false;
      audioReady = audioContext.state === "running";
      if (audioReady) {
        pendingAudioCues.splice(0).forEach(playTonePattern);
      } else {
        pendingAudioCues = [];
        announceCue("AUDIO BLOCKED", "Visual cues remain active");
      }
      updateCueReadout();
    }).catch(() => {
      audioResumePending = false;
      pendingAudioCues = [];
      announceCue("AUDIO BLOCKED", "Visual cues remain active");
    });
  }

  function playTonePattern(kind) {
    if (!audioReady || audioMuted || !audioContext) return;
    const patterns = {
      valid: { notes: [523, 784], interval: 0.105, duration: 0.09, type: "triangle", volume: 0.035 },
      warning: { notes: [392, 294], interval: 0.14, duration: 0.13, type: "sawtooth", volume: 0.022 },
      complete: { notes: [523, 659, 784], interval: 0.13, duration: 0.16, type: "sine", volume: 0.04 }
    };
    const pattern = patterns[kind];
    if (!pattern) return;
    pattern.notes.forEach((frequency, index) => {
      const startAt = audioContext.currentTime + index * pattern.interval;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = pattern.type;
      oscillator.frequency.setValueAtTime(frequency, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(pattern.volume, startAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + pattern.duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.onended = () => {
        activeAudioNodes.delete(oscillator);
        oscillator.disconnect();
        gain.disconnect();
      };
      activeAudioNodes.add(oscillator);
      oscillator.start(startAt);
      oscillator.stop(startAt + pattern.duration + 0.02);
    });
  }

  function playCue(kind, label, detail) {
    announceCue(label, detail);
    if (audioMuted || !audioReady) {
      if (!audioMuted && audioResumePending) {
        if (pendingAudioCues.length === 3) pendingAudioCues.shift();
        pendingAudioCues.push(kind);
      }
      return;
    }
    playTonePattern(kind);
  }

  function toggleSound() {
    audioMuted = !audioMuted;
    refreshSoundToggle();
    if (audioMuted) {
      pendingAudioCues = [];
      activeAudioNodes.forEach((oscillator) => oscillator.stop());
      announceCue("SOUND MUTED", "Visual cues remain active");
      return;
    }
    announceCue("SOUND ON", "Valid actions, warnings, and completion have distinct tones");
    unlockAudioFromInput();
  }

  function setAction(action, source, pressed) {
    let sources = actionSources.get(action);
    if (!sources) {
      sources = new Set();
      actionSources.set(action, sources);
    }
    if (pressed) {
      sources.add(source);
    } else {
      sources.delete(source);
    }
    if (sources.size > 0) {
      heldActions.add(action);
    } else {
      heldActions.delete(action);
      actionSources.delete(action);
    }
    pointerButtons.forEach((button) => {
      if (button.dataset.action === action) {
        button.setAttribute("aria-pressed", String(heldActions.has(action)));
      }
    });
  }

  function clearHeldInputs() {
    heldActions.clear();
    actionSources.clear();
    pointerButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
  }

  function groundAt(x) {
    return 432;
  }

  function setLevelConfiguration(levelNumber) {
    const level = LEVEL_CONFIGS[levelNumber];
    if (!level) throw new Error(`Unknown rescue level: ${levelNumber}`);
    currentLevelNumber = levelNumber;
    currentLevel = level;
    levelKicker.textContent = currentLevel.kicker;

    level.pads.forEach((definition, index) => {
      const pad = pads[index];
      Object.assign(pad, definition);
      const landing = landingObjects[index];
      const survivors = survivorObjects[index];
      const landingState = index === 1 ? "selected" : "idle";
      const survivorState = definition.people === 0 ? "completed" : index === 1 ? "selected" : "idle";
      const landingPosition = { x: definition.x, y: groundAt(definition.x) };
      const survivorPosition = { x: definition.x, y: groundAt(definition.x) - 18 };

      landing.resetValue = {
        position: landingPosition,
        shape: { ...landing.shape },
        state: landingState,
        remaining: 0
      };
      survivors.resetValue = {
        position: survivorPosition,
        shape: { ...survivors.shape },
        state: survivorState,
        remaining: definition.people
      };
    });

    const base = level.pads[0];
    const helicopterPosition = { x: base.x, y: groundAt(base.x) - HELI_BOTTOM_OFFSET };
    helicopter.resetValue = {
      position: helicopterPosition,
      shape: { ...helicopter.shape },
      state: "idle",
      remaining: 0,
      motion: { vx: 0, vy: 0, grounded: true, rotor: 0 }
    };
  }

  function updateStageGeometry(dt) {
    padVelocities.fill(0);
    if (!currentLevel.constraints) return;
    if (dt > 0) levelClock += dt;
    currentLevel.constraints.movingTracks.forEach((track, index) => {
      if (!track) return;
      const pad = pads[index];
      const landing = landingObjects[index];
      const previousX = landing.position.x;
      const x = currentLevel.pads[index].x + Math.sin(levelClock * track.speed + track.phase) * track.amplitude;
      const deltaX = x - previousX;
      padVelocities[index] = dt > 0 ? deltaX / dt : 0;
      pad.x = x;
      landing.position.x = x;
      survivorObjects[index].position.x = x;
      if (dt > 0 && state === "landed" && activePad === pad) {
        helicopter.x += deltaX;
      }
    });
  }

  function formatClock(seconds) {
    const rounded = Math.max(0, Math.ceil(seconds - 1e-6));
    return `${String(Math.floor(rounded / 60)).padStart(2, "0")}:${String(rounded % 60).padStart(2, "0")}`;
  }

  function challengeState() {
    if (!currentLevel.constraints) return null;
    const challenger = currentLevel.constraints.challenger;
    const cycleLength = challenger.warningSeconds + challenger.activeSeconds + challenger.recoverySeconds;
    const cycleTime = missionElapsed % cycleLength;
    const direction = Math.floor(missionElapsed / cycleLength) % 2 === 0 ? 1 : -1;
    if (cycleTime < challenger.warningSeconds - 1e-6) {
      return { phase: "warning", secondsRemaining: challenger.warningSeconds - cycleTime, direction };
    }
    if (cycleTime < challenger.warningSeconds + challenger.activeSeconds - 1e-6) {
      return {
        phase: "active",
        secondsRemaining: challenger.warningSeconds + challenger.activeSeconds - cycleTime,
        direction
      };
    }
    return {
      phase: "recovery",
      secondsRemaining: cycleLength - cycleTime,
      direction
    };
  }

  function triggerFeedback(kind, object) {
    feedback = {
      kind,
      target: object,
      elapsed: 0,
      duration: 0.75
    };
  }

  function updateFeedback(dt) {
    if (!feedback) return;
    feedback.elapsed += dt;
    if (feedback.elapsed >= feedback.duration) feedback = null;
  }

  function showInvalidTouchdown(reason, pad) {
    const padIndex = pads.indexOf(pad);
    triggerFeedback("invalid", padIndex >= 0 ? landingObjects[padIndex] : helicopter);
    message = `PICKUP BLOCKED · ${reason}`;
    playCue("warning", "TOUCHDOWN BLOCKED", reason);
    missionStatus.textContent = "PICKUP BLOCKED";
    briefingTitle.textContent = "Try another approach";
    briefingCopy.textContent = `Touch down inside a marked pad under ${MAX_LANDING_HORIZONTAL_SPEED} horizontal and ${MAX_LANDING_VERTICAL_SPEED} vertical px/s.`;
  }

  function recordMissionResult(result) {
    if (missionResult) return false;
    missionResult = result;
    state = result.state;
    clearHeldInputs();
    missionStatus.textContent = result.status;
    briefingTitle.textContent = result.title;
    briefingCopy.textContent = result.detail;
    message = result.message;
    if (result.outcome === "win") {
      playCue("complete", "MISSION COMPLETE", "All survivors are home");
    } else {
      playCue("warning", result.status, result.message);
    }
    startButton.textContent = currentLevelNumber === 2
      ? "Retry stage"
      : result.outcome === "win" ? "Fly again" : "Try again";
    resetButton.textContent = "Retry mission";
    nextButton.hidden = result.outcome !== "win" || currentLevelNumber !== 1;
    playAgainButton.hidden = currentLevelNumber !== 2;
    return true;
  }

  function timeExpired() {
    missionElapsed = currentLevel.constraints.countdownSeconds;
    recordMissionResult({
      outcome: "failure",
      state: "time-expired",
      status: "TIME EXPIRED",
      title: "Rescue window closed",
      detail: `The ${currentLevel.constraints.countdownSeconds}-second response window ended before everyone returned. Retry Level 2 and keep the drifting decks in view.`,
      message: "TIME EXPIRED · RETRY THE RESCUE"
    });
  }

  function startMission() {
    resetMission();
    state = "flying";
    helicopter.grounded = true;
    helicopter.state = "selected";
    firstHintActive = currentLevel.showFirstHint;
    message = "Lift off · land gently beside the marked survivors";
    missionStatus.textContent = "AIRBORNE";
    briefingTitle.textContent = "Rescue in progress";
    briefingCopy.textContent = currentLevelNumber === 1
      ? `Untimed objective: extract all ${totalSurvivors()} survivors, then land safely at the red base. R or Reset mission starts fresh.`
      : currentLevel.briefing;
    startButton.textContent = "Restart mission";
    announceCue("RESCUE STARTED", "Fly slowly and extract survivors");
    if (currentLevel.constraints) {
      lastChallengePhase = "warning";
      playCue("warning", "GUST WARNING", "Crosswind approaching in 2.5 seconds");
    }
  }

  function restoreInteractiveObjects() {
    sceneObjects.forEach((object) => {
      const resetValue = object.resetValue;
      object.position = { ...resetValue.position };
      object.shape = { ...resetValue.shape };
      object.state = resetValue.state;
      object.remaining = resetValue.remaining;
      if (object === helicopter) Object.assign(object, resetValue.motion);
    });
  }

  function setWaypoint(index) {
    waypointIndex = index;
    const activeIndex = state === "landed" ? pads.indexOf(activePad) : -1;
    landingObjects.forEach((object, objectIndex) => {
      if (object.state !== "completed") {
        object.state = objectIndex === index || objectIndex === activeIndex ? "selected" : "idle";
      }
    });
    survivorObjects.forEach((object, objectIndex) => {
      if (object.remaining > 0) {
        object.state = objectIndex === index || objectIndex === activeIndex ? "selected" : "idle";
      }
    });
  }

  function resetMission() {
    levelClock = 0;
    windPhase = 0;
    levelKicker.textContent = currentLevel.kicker;
    restoreInteractiveObjects();
    updateStageGeometry(0);
    clearHeldInputs();
    state = "briefing";
    rescued = 0;
    missionElapsed = 0;
    extractionProgress = 0;
    missionResult = null;
    feedback = null;
    pendingAudioCues = [];
    lastChallengePhase = null;
    activePad = pads[0];
    waypointIndex = 1;
    firstHintActive = false;
    particles = [];
    message = "Click Start Rescue when ready";
    missionStatus.textContent = "AWAITING PILOT";
    briefingTitle.textContent = "Pilot briefing";
    briefingCopy.textContent = currentLevel.briefing;
    startButton.textContent = "Start rescue";
    resetButton.textContent = "Reset mission";
    nextButton.hidden = true;
    playAgainButton.hidden = true;
    announceCue("MISSION RESET", "Ready for a new rescue");
  }

  function spriteBounds(object) {
    return {
      left: object.position.x - object.shape.width / 2,
      right: object.position.x + object.shape.width / 2,
      top: object.position.y - object.shape.height / 2,
      bottom: object.position.y + object.shape.height / 2
    };
  }

  function padAtTouchdown() {
    const vehicle = spriteBounds(helicopter);
    const index = landingObjects.findIndex((object) => {
      const pad = spriteBounds(object);
      return vehicle.left >= pad.left && vehicle.right <= pad.right &&
        vehicle.bottom >= pad.top && vehicle.bottom <= pad.bottom;
    });
    return index < 0 ? null : pads[index];
  }

  function touchdownFailure(pad, horizontalSpeed, verticalSpeed) {
    if (pad === null) return "OUTSIDE MARKED PAD";
    if (Math.abs(horizontalSpeed) >= MAX_LANDING_HORIZONTAL_SPEED) return "HORIZONTAL SPEED";
    if (Math.abs(verticalSpeed) >= MAX_LANDING_VERTICAL_SPEED) return "DESCENT SPEED";
    return "";
  }

  function containsPoint(object, point) {
    const { x, y } = object.position;
    if (object.shape.type === "rectangle") {
      return Math.abs(point.x - x) <= object.shape.width / 2 + POINTER_HIT_EPSILON &&
        Math.abs(point.y - y) <= object.shape.height / 2 + POINTER_HIT_EPSILON;
    }
    if (object.shape.type === "circle") {
      return Math.hypot(point.x - x, point.y - y) <= object.shape.radius + POINTER_HIT_EPSILON;
    }
    return false;
  }

  function crash() {
    helicopter.grounded = false;
    helicopter.vx = 0;
    helicopter.vy = 0;
    recordMissionResult({
      outcome: "failure",
      state: "crashed",
      status: "AIRCRAFT DOWN",
      title: "Hard landing",
      detail: "The aircraft needs a restart. Keep your horizontal drift down and touch down softly on a marked pad.",
      message: "HARD LANDING · RESTART THE MISSION"
    });
    createBurst(helicopter.x, helicopter.y, "#ffbd73", 24);
  }

  function finalVictoryCheck(pad, safeTouchdown) {
    if (!safeTouchdown) return { passed: false, reason: "SAFE TOUCHDOWN REQUIRED" };
    if (pad.type !== "base") return { passed: false, reason: "RETURN TO BASE" };
    if (rescued !== totalSurvivors() || !allSurvivorsRescued()) {
      const missing = Math.max(0, totalSurvivors() - rescued);
      const reason = missing > 0
        ? `RESCUE ${missing} MORE SURVIVOR${missing === 1 ? "" : "S"}`
        : "SURVIVOR COMPLETION NOT VERIFIED";
      return { passed: false, reason };
    }
    if (currentLevel.constraints &&
      missionElapsed >= currentLevel.constraints.countdownSeconds - 1e-6) {
      return { passed: false, reason: "COUNTDOWN EXPIRED" };
    }
    return { passed: true, reason: "" };
  }

  function land(pad, safeTouchdown) {
    helicopter.grounded = true;
    helicopter.y = groundAt(helicopter.x) - HELI_BOTTOM_OFFSET;
    helicopter.vx = 0;
    helicopter.vy = 0;
    helicopter.state = "idle";
    activePad = pad;
    extractionProgress = 0;
    const padIndex = pads.indexOf(pad);
    const survivorObject = padIndex >= 0 ? survivorObjects[padIndex] : null;
    if (safeTouchdown && padIndex >= 0) {
      triggerFeedback("success", landingObjects[padIndex]);
      const finalLanding = pad.type === "base" && finalVictoryCheck(pad, true).passed;
      if (!finalLanding) playCue("valid", "SAFE LANDING", `${pad.name} touchdown accepted`);
    }
    if (padIndex >= 0) {
      landingObjects[padIndex].state = survivorObject.remaining > 0 ? "selected" : "completed";
      if (survivorObject.remaining > 0) survivorObject.state = "selected";
    }
    if (pad.type === "rescue" && survivorObject.remaining > 0) {
      state = "landed";
      missionStatus.textContent = "ON THE GROUND";
      message = `RESCUE LANDING · HOLD E TO EXTRACT ${survivorObject.remaining}`;
      briefingTitle.textContent = `${survivorObject.remaining} survivor${survivorObject.remaining > 1 ? "s" : ""} waiting`;
      briefingCopy.textContent = "Keep the helicopter settled and hold E to bring everyone aboard. Lift off with ↑ when ready.";
    } else {
      state = "landed";
      const victory = finalVictoryCheck(pad, safeTouchdown);
      missionStatus.textContent = pad.type === "base" && victory.passed ? "MISSION COMPLETE" : "ON THE GROUND";
      if (pad.type === "base" && victory.passed) {
        helicopter.state = "completed";
        landingObjects[padIndex].state = "completed";
        recordMissionResult({
          outcome: "win",
          state: "complete",
          status: "MISSION COMPLETE",
          title: "Everyone is safe",
          detail: "Rescue complete. You brought every survivor back to the coastal response base.",
          message: "ALL SURVIVORS HOME · MISSION COMPLETE"
        });
      } else if (pad.type === "base") {
        missionStatus.textContent = "OBJECTIVE INCOMPLETE";
        message = `MISSION INCOMPLETE · ${victory.reason}`;
        briefingTitle.textContent = "Not quite yet";
        briefingCopy.textContent = `${victory.reason}. Lift off and complete the remaining objective before returning to base.`;
      } else {
        message = pad.type === "training-floor" ? "SAFE FLOOR LANDING · APPROACH A MARKED RESCUE PAD" : "PAD SECURE · LIFT OFF WHEN READY";
        briefingTitle.textContent = pad.type === "training-floor" ? "Practice landing" : "Rescue pad secure";
        briefingCopy.textContent = pad.type === "training-floor" ? "No damage. Lift off and aim for a marked rescue pad to extract survivors." : "No survivors remain at this site. Lift off and continue to the next marked rescue pad.";
      }
    }
  }

  function totalSurvivors() {
    return pads.reduce((total, pad) => total + pad.people, 0);
  }

  function allSurvivorsRescued() {
    return survivorObjects.slice(1).every((object) => object.remaining === 0 && object.state === "completed");
  }

  function extract(dt) {
    if (state !== "landed" || !heldActions.has("extract")) {
      extractionProgress = Math.max(0, extractionProgress - dt * 0.45);
      return;
    }
    const padIndex = pads.indexOf(activePad);
    if (padIndex < 0 || activePad.type !== "rescue") return;
    const survivorObject = survivorObjects[padIndex];
    if (survivorObject.state !== "selected" || survivorObject.remaining <= 0) return;
    extractionProgress += dt;
    if (extractionProgress >= 1.15) {
      extractionProgress = 0;
      survivorObject.remaining -= 1;
      rescued += 1;
      triggerFeedback("success", survivorObject);
      playCue("valid", "SURVIVOR SECURED", `${rescued} of ${totalSurvivors()} aboard`);
      createBurst(helicopter.x, helicopter.y - 20, "#b8f1c8", 14);
      if (survivorObject.remaining === 0) {
        survivorObject.state = "completed";
        landingObjects[padIndex].state = "completed";
        message = `SURVIVORS SECURE · ${rescued} / ${totalSurvivors()} ABOARD`;
        briefingTitle.textContent = "Site cleared";
        briefingCopy.textContent = "Everyone here is aboard. Lift off and follow the flare to the next rescue bay.";
        missionStatus.textContent = "SITE CLEARED";
      } else {
        message = `EXTRACTING · ${survivorObject.remaining} REMAIN`;
        briefingTitle.textContent = `${survivorObject.remaining} survivor${survivorObject.remaining > 1 ? "s" : ""} still waiting`;
      }
    }
  }

  function update(dt) {
    windPhase += dt;
    helicopter.rotor += dt * (helicopter.grounded ? 11 : 28);
    updateFeedback(dt);
    updateParticles(dt);
    if (state === "flying" || state === "landed") {
      missionElapsed += dt;
      updateStageGeometry(dt);
      if (currentLevel.constraints && missionElapsed >= currentLevel.constraints.countdownSeconds - 1e-6) {
        timeExpired();
        return;
      }
      const challenge = challengeState();
      if (challenge && challenge.phase !== lastChallengePhase) {
        lastChallengePhase = challenge.phase;
        if (challenge.phase === "warning") {
          playCue("warning", "GUST WARNING", "Crosswind approaching");
        }
      }
    }
    if (state !== "flying" && state !== "landed") return;
    extract(dt);
    if (state !== "flying" && state !== "landed") return;

    if (helicopter.grounded) {
      if (heldActions.has("lift")) {
        helicopter.grounded = false;
        helicopter.vy = -118;
        helicopter.vx *= 0.5;
        helicopter.state = "selected";
        firstHintActive = false;
        state = "flying";
        missionStatus.textContent = "AIRBORNE";
        message = "IN FLIGHT · APPROACH THE NEXT PAD SLOWLY";
        briefingTitle.textContent = "Rescue in progress";
        briefingCopy.textContent = "Click a pad to set a waypoint. Steer with ← and →, adjust height with ↑ and ↓. Approach slowly before landing.";
        startButton.textContent = "Restart mission";
      }
      return;
    }

    const thrust = heldActions.has("lift");
    const descend = heldActions.has("descend");
    const left = heldActions.has("left");
    const right = heldActions.has("right");
    const challenge = challengeState();
    const wind = challenge && challenge.phase === "active"
      ? challenge.direction * currentLevel.constraints.challenger.windAcceleration
      : 0;

    helicopter.vx += ((right ? 195 : 0) - (left ? 195 : 0) + wind) * dt;
    helicopter.vy += (GRAVITY + (thrust ? -510 : 0) + (descend ? 185 : 0)) * dt;
    helicopter.vx *= Math.pow(0.985, dt * 60);
    helicopter.vy *= Math.pow(0.998, dt * 60);
    helicopter.vx = Math.max(-190, Math.min(190, helicopter.vx));
    helicopter.vy = Math.max(-240, Math.min(260, helicopter.vy));

    const oldBottom = helicopter.y + HELI_BOTTOM_OFFSET;
    helicopter.x += helicopter.vx * dt;
    helicopter.y += helicopter.vy * dt;
    if (helicopter.x < 28 || helicopter.x > WIDTH - 28) {
      helicopter.x = Math.max(28, Math.min(WIDTH - 28, helicopter.x));
      helicopter.vx *= -0.3;
    }

    const newBottom = helicopter.y + HELI_BOTTOM_OFFSET;
    const ground = groundAt(helicopter.x);
    if (newBottom >= ground && oldBottom <= ground + Math.max(0, helicopter.vy * dt) + 1) {
      const pad = padAtTouchdown();
      const padIndex = pads.indexOf(pad);
      const platformSpeed = padIndex < 0 ? 0 : padVelocities[padIndex];
      const failure = touchdownFailure(pad, helicopter.vx - platformSpeed, helicopter.vy);
      if (!failure) {
        land(pad, true);
      } else if (TRAINING_MODE) {
        land({ x: helicopter.x, name: "TRAINING FLOOR", type: "training-floor", people: 0 }, false);
        showInvalidTouchdown(failure, pad);
      } else {
        crash();
      }
    } else if (newBottom > ground + 8) {
      if (TRAINING_MODE) {
        const pad = padAtTouchdown();
        const padIndex = pads.indexOf(pad);
        const platformSpeed = padIndex < 0 ? 0 : padVelocities[padIndex];
        const failure = touchdownFailure(pad, helicopter.vx - platformSpeed, helicopter.vy) || "DESCENT SPEED";
        land({ x: helicopter.x, name: "TRAINING FLOOR", type: "training-floor", people: 0 }, false);
        showInvalidTouchdown(failure, pad);
      } else {
        crash();
      }
    }

    if (helicopter.y < 68) {
      helicopter.y = 68;
      helicopter.vy = Math.max(0, helicopter.vy);
    }
  }

  function createBurst(x, y, color, count) {
    if (prefersReducedMotion) return;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 25 + Math.random() * 100;
      particles.push({
        x, y, color,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.4 + Math.random() * 0.5,
        maxLife: 0.9,
        size: 1.5 + Math.random() * 2
      });
    }
  }

  function updateParticles(dt) {
    particles = particles.filter((particle) => particle.life > 0);
    particles.forEach((particle) => {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.life -= dt;
    });
  }

  function drawLandscape() {
    const wall = ctx.createLinearGradient(0, 0, 0, 432);
    wall.addColorStop(0, "#19323a");
    wall.addColorStop(0.56, "#28434a");
    wall.addColorStop(1, "#334d4d");
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "#152b33";
    ctx.fillRect(0, 0, WIDTH, 103);
    ctx.fillStyle = "#355058";
    ctx.fillRect(0, 98, WIDTH, 8);
    ctx.fillStyle = "rgba(161, 197, 177, 0.12)";
    ctx.fillRect(0, 107, WIDTH, 2);

    for (let x = 28; x < WIDTH; x += 160) {
      ctx.fillStyle = "rgba(15, 33, 39, 0.36)";
      ctx.fillRect(x, 116, 4, 300);
      ctx.fillStyle = "rgba(173, 202, 177, 0.08)";
      ctx.fillRect(x + 5, 116, 1, 300);
    }

    for (const x of [70, 265, 460, 655, 850]) {
      ctx.fillStyle = "#1c363d";
      ctx.fillRect(x, 163, 126, 116);
      ctx.fillStyle = "#526b67";
      ctx.fillRect(x + 5, 168, 116, 101);
      ctx.fillStyle = "#6d8881";
      ctx.fillRect(x + 10, 173, 106, 91);
      ctx.fillStyle = "rgba(213, 227, 197, 0.1)";
      ctx.fillRect(x + 10, 173, 106, 45);
      ctx.fillStyle = "#394e4c";
      ctx.fillRect(x + 61, 168, 4, 101);
      ctx.fillRect(x + 5, 215, 116, 4);
      ctx.fillStyle = "rgba(215, 224, 192, 0.09)";
      ctx.fillRect(x + 15, 180, 34, 3);
    }

    ctx.fillStyle = "#213a40";
    ctx.fillRect(397, 290, 166, 126);
    ctx.fillStyle = "#30494a";
    ctx.fillRect(406, 299, 148, 117);
    ctx.strokeStyle = "rgba(159, 189, 169, 0.23)";
    ctx.lineWidth = 2;
    ctx.strokeRect(406, 299, 148, 117);
    ctx.fillStyle = "rgba(15, 32, 38, 0.24)";
    ctx.fillRect(421, 310, 118, 106);

    ctx.fillStyle = "#a7bd9f";
    ctx.font = "bold 9px Consolas, monospace";
    ctx.fillText(currentLevelNumber === 2 ? "DRIFTING DECK RESPONSE" : "RESCUE TRAINING BAY", 28, 132);
    ctx.textAlign = "right";
    ctx.fillStyle = "#859d91";
    ctx.font = "8px Consolas, monospace";
    ctx.fillText(currentLevel.constraints
      ? `MOVING PLATFORMS  /  ${currentLevel.constraints.countdownSeconds} SECOND LIMIT`
      : "CALM AIR  /  NO ACTIVE HAZARDS", 932, 132);
    ctx.textAlign = "left";

    const floor = ctx.createLinearGradient(0, 432, 0, HEIGHT);
    floor.addColorStop(0, "#425653");
    floor.addColorStop(1, "#253a3c");
    ctx.fillStyle = floor;
    ctx.fillRect(0, 432, WIDTH, HEIGHT - 432);
    ctx.fillStyle = "#b8c89f";
    ctx.fillRect(0, 430, WIDTH, 2);
    ctx.fillStyle = "rgba(196, 209, 171, 0.11)";
    ctx.fillRect(0, 435, WIDTH, 1);

    for (let x = 25; x < WIDTH; x += 80) {
      ctx.fillStyle = "rgba(207, 218, 186, 0.12)";
      ctx.fillRect(x, 471, 42, 2);
      ctx.fillStyle = "rgba(20, 39, 41, 0.22)";
      ctx.fillRect(x, 503, 56, 1);
    }
    ctx.fillStyle = "rgba(224, 197, 117, 0.42)";
    ctx.fillRect(0, 528, WIDTH, 2);
  }

  function drawStageTracks() {
    if (!currentLevel.constraints) return;
    currentLevel.constraints.movingTracks.forEach((track, index) => {
      if (!track) return;
      const center = currentLevel.pads[index].x;
      const y = 418;
      ctx.strokeStyle = "rgba(224, 190, 110, 0.43)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(center - track.amplitude, y);
      ctx.lineTo(center + track.amplitude, y);
      ctx.stroke();
      ctx.strokeStyle = "rgba(243, 215, 145, 0.7)";
      ctx.lineWidth = 1;
      for (const end of [center - track.amplitude, center + track.amplitude]) {
        ctx.beginPath();
        ctx.moveTo(end, y - 3);
        ctx.lineTo(end, y + 3);
        ctx.stroke();
      }
      ctx.fillStyle = "#f0d477";
      ctx.fillRect(landingObjects[index].position.x - 2, y - 3, 4, 6);
    });
  }

  function drawPad(pad, index) {
    const landingObject = landingObjects[index];
    const survivorObject = survivorObjects[index];
    const padX = landingObject.position.x;
    const survivorX = survivorObject.position.x;
    const y = landingObject.position.y;
    const survivorY = survivorObject.position.y;
    const isBase = pad.type === "base";
    const hasSurvivors = survivorObject.remaining > 0;
    const selected = landingObject.state === "selected" || survivorObject.state === "selected";
    const completed = landingObject.state === "completed" || survivorObject.state === "completed";
    if (waypointIndex === index) {
      ctx.strokeStyle = "rgba(248, 241, 190, 0.88)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(padX, y - 40, 15 + Math.sin(windPhase * 2) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#f6edb8";
      ctx.font = "bold 7px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("SELECTED", padX, y - 61);
      ctx.textAlign = "left";
    }
    ctx.fillStyle = completed
      ? "rgba(121, 226, 168, 0.36)"
      : selected
        ? "rgba(235, 218, 121, 0.4)"
        : isBase
          ? "rgba(230, 107, 82, 0.42)"
          : "rgba(177, 235, 132, 0.2)";
    ctx.fillRect(padX - landingObject.shape.width / 2, y - 8, landingObject.shape.width, 16);
    ctx.strokeStyle = completed ? "#82e9b0" : selected ? "#f5df83" : isBase ? "#ff9476" : "#9bc58b";
    ctx.lineWidth = selected || completed ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(padX - landingObject.shape.width / 2, y - 5);
    ctx.lineTo(padX + landingObject.shape.width / 2, y - 5);
    ctx.stroke();
    ctx.fillStyle = completed ? "#a5f2c5" : selected ? "#fff0a5" : isBase ? "#ffad89" : "#b4d99b";
    ctx.font = "bold 8px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(pad.name, padX, y + 21);
    ctx.textAlign = "left";
    if (hasSurvivors) {
      ctx.fillStyle = selected ? "rgba(255, 215, 106, 0.27)" : "rgba(243, 207, 116, 0.12)";
      ctx.beginPath();
      ctx.arc(survivorX, survivorY, (selected ? survivorObject.shape.radius : survivorObject.shape.radius - 5) + Math.sin(windPhase * 2 + index) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = selected ? "#ffe282" : "#dcae67";
      ctx.lineWidth = selected ? 2 : 1;
      ctx.stroke();
      ctx.fillStyle = selected ? "#ffe7a0" : "#edc879";
      ctx.font = "bold 9px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`SOS ×${survivorObject.remaining}`, survivorX, survivorY - 13);
      ctx.textAlign = "left";
      const count = survivorObject.remaining;
      if (count === 1) {
        drawPerson(survivorX, survivorY + 3);
      } else {
        drawPerson(survivorX - 8, survivorY + 3);
        drawPerson(survivorX + 8, survivorY + 3);
      }
    } else if (!isBase) {
      ctx.fillStyle = "#a9f0c4";
      ctx.font = "bold 8px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("✓ SECURE", survivorX, survivorY + 3);
      ctx.textAlign = "left";
    }
  }

  function drawPerson(x, y) {
    ctx.fillStyle = "#e7bb78";
    ctx.beginPath();
    ctx.arc(x, y - 7, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#344b48";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y + 4);
    ctx.moveTo(x - 4, y - 1);
    ctx.lineTo(x + 4, y - 1);
    ctx.moveTo(x, y + 4);
    ctx.lineTo(x - 3, y + 8);
    ctx.moveTo(x, y + 4);
    ctx.lineTo(x + 3, y + 8);
    ctx.stroke();
  }

  function drawHelicopter() {
    const { x, y } = helicopter;
    ctx.save();
    ctx.translate(x, y);
    if (!helicopter.grounded && helicopter.vx < -5) ctx.scale(-1, 1);

    ctx.fillStyle = "rgba(18, 42, 42, 0.15)";
    ctx.beginPath();
    ctx.ellipse(0, HELI_BOTTOM_OFFSET + 7, 24, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#283f3b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-13, 9);
    ctx.lineTo(-18, 15);
    ctx.moveTo(13, 9);
    ctx.lineTo(18, 15);
    ctx.moveTo(-18, 15);
    ctx.lineTo(18, 15);
    ctx.stroke();

    ctx.fillStyle = helicopter.state === "completed" ? "#91dfad" : helicopter.state === "selected" ? "#efbd70" : "#c58d55";
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e9b66d";
    ctx.beginPath();
    ctx.moveTo(7, -5);
    ctx.lineTo(25, -2);
    ctx.lineTo(22, 2);
    ctx.lineTo(12, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#a9d1c5";
    ctx.beginPath();
    ctx.ellipse(7, -3, 7, 5, 0.08, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#546e64";
    ctx.fillRect(-21, -2, 6, 3);

    ctx.strokeStyle = "#384e43";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(0, -13);
    ctx.moveTo(-27, -13);
    ctx.lineTo(27, -13);
    ctx.stroke();
    ctx.save();
    ctx.translate(0, -13);
    ctx.rotate(helicopter.rotor);
    ctx.strokeStyle = "rgba(49, 65, 55, 0.82)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.lineTo(28, 0);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function drawProgress() {
    const x = 25;
    const y = 25;
    const challenge = challengeState();
    ctx.fillStyle = "rgba(13, 37, 42, 0.73)";
    ctx.beginPath();
    ctx.roundRect(x, y, 220, 74, 9);
    ctx.fill();
    ctx.fillStyle = "#e8f0df";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText(currentLevel.title, x + 13, y + 19);
    ctx.fillStyle = "#a2b9a9";
    ctx.font = "9px Consolas, monospace";
    ctx.fillText("SAVED", x + 13, y + 41);
    ctx.fillStyle = "#e8c67e";
    ctx.font = "bold 16px 'Segoe UI', sans-serif";
    ctx.fillText(`${rescued} / ${totalSurvivors()}`, x + 59, y + 44);

    for (let i = 0; i < totalSurvivors(); i += 1) {
      const markerX = x + 142 + i * 14;
      ctx.fillStyle = i < rescued ? "#a5e3b1" : "rgba(224, 235, 214, 0.18)";
      ctx.beginPath();
      ctx.arc(markerX, y + 39, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = i < rescued ? "#d2f3b3" : "rgba(224, 235, 214, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const timerLabel = currentLevel.constraints
      ? formatClock(currentLevel.constraints.countdownSeconds - missionElapsed)
      : formatClock(Math.floor(missionElapsed));
    ctx.fillStyle = "#a2b9a9";
    ctx.font = currentLevel.constraints ? "8px Consolas, monospace" : "9px Consolas, monospace";
    ctx.fillText(currentLevel.constraints ? "TIME LEFT" : "ELAPSED", x + 13, y + 62);
    ctx.fillStyle = "#dce9d7";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText(timerLabel, x + (currentLevel.constraints ? 70 : 59), y + 62);

    ctx.fillStyle = "rgba(13, 37, 42, 0.67)";
    ctx.beginPath();
    ctx.roundRect(WIDTH - 250, y, 225, challenge ? 90 : 66, 9);
    ctx.fill();
    ctx.textAlign = "left";
    if (challenge) {
      const phaseTitle = challenge.phase === "warning"
        ? "GUST WARNING"
        : challenge.phase === "active"
          ? "CROSSWIND ACTIVE"
          : "RECOVERY WINDOW";
      const phaseDetail = challenge.phase === "warning"
        ? `GUST IN ${challenge.secondsRemaining.toFixed(1)}s`
        : challenge.phase === "active"
          ? `PUSH ${challenge.direction > 0 ? "RIGHT" : "LEFT"} · ${challenge.secondsRemaining.toFixed(1)}s`
          : `CLEAR AIR · ${challenge.secondsRemaining.toFixed(1)}s`;
      ctx.fillStyle = challenge.phase === "active" ? "#ff9a79" : challenge.phase === "warning" ? "#f0d98f" : "#a9dfb1";
      ctx.font = "bold 9px Consolas, monospace";
      ctx.fillText(phaseTitle, WIDTH - 237, y + 18);
      ctx.font = "8px Consolas, monospace";
      ctx.fillText(phaseDetail, WIDTH - 237, y + 37);
      ctx.fillStyle = "#f0d98f";
      ctx.fillText(`PAD · H < ${MAX_LANDING_HORIZONTAL_SPEED} · V < ${MAX_LANDING_VERTICAL_SPEED}`, WIDTH - 237, y + 57);
      ctx.fillStyle = "#a9dfb1";
      ctx.fillText("HOLD E · EXTRACT", WIDTH - 237, y + 77);
    } else {
      ctx.fillStyle = "#b5caba";
      ctx.font = "bold 9px Consolas, monospace";
      ctx.fillText("SAFE LANDING", WIDTH - 237, y + 18);
      ctx.fillStyle = "#f0d98f";
      ctx.font = "8px Consolas, monospace";
      ctx.fillText(`PAD · H < ${MAX_LANDING_HORIZONTAL_SPEED} · V < ${MAX_LANDING_VERTICAL_SPEED} px/s`, WIDTH - 237, y + 37);
      ctx.fillStyle = "#a9dfb1";
      ctx.fillText("HOLD E · EXTRACT", WIDTH - 237, y + 54);
    }
    ctx.textAlign = "left";
  }

  function drawFirstHint() {
    if (!firstHintActive) return;
    const text = "FIRST MOVE  ·  ↑  LIFT OFF";
    ctx.font = "bold 8px Consolas, monospace";
    const width = ctx.measureText(text).width + 20;
    const x = Math.max(12, Math.min(WIDTH - width - 12, helicopter.x - width / 2));
    const y = Math.max(112, helicopter.y - 60);
    ctx.fillStyle = "rgba(15, 35, 38, 0.94)";
    ctx.beginPath();
    ctx.roundRect(x, y, width, 25, 7);
    ctx.fill();
    ctx.strokeStyle = "#f0d477";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#f2df9e";
    ctx.textAlign = "center";
    ctx.fillText(text, x + width / 2, y + 16);
    ctx.textAlign = "left";
  }

  function drawFeedback() {
    if (!feedback) return;
    const { position, shape } = feedback.target;
    const pulse = prefersReducedMotion
      ? 0.5
      : 0.5 + Math.sin(feedback.elapsed / feedback.duration * Math.PI * 4) * 0.5;
    ctx.save();
    ctx.globalAlpha = prefersReducedMotion ? 1 : 0.72 + pulse * 0.28;
    ctx.strokeStyle = feedback.kind === "success" ? "#a9f0c4" : "#ff716b";
    ctx.lineWidth = prefersReducedMotion ? 3 : 2 + pulse * 2;
    ctx.shadowColor = feedback.kind === "success" ? "#8ff0b2" : "#ff665f";
    ctx.shadowBlur = prefersReducedMotion ? 0 : 4 + pulse * 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (shape.type === "circle") {
      ctx.arc(position.x, position.y, shape.radius, 0, Math.PI * 2);
    } else {
      ctx.rect(
        position.x - shape.width / 2,
        position.y - shape.height / 2,
        shape.width,
        shape.height
      );
    }
    ctx.stroke();

    if (feedback.kind === "invalid") {
      const halfWidth = shape.type === "circle" ? shape.radius * 0.42 : shape.width * 0.32;
      const halfHeight = shape.type === "circle" ? shape.radius * 0.42 : shape.height * 0.28;
      ctx.lineWidth = prefersReducedMotion ? 2 : 1.5 + pulse;
      ctx.beginPath();
      ctx.moveTo(position.x - halfWidth, position.y - halfHeight);
      ctx.lineTo(position.x + halfWidth, position.y + halfHeight);
      ctx.moveTo(position.x + halfWidth, position.y - halfHeight);
      ctx.lineTo(position.x - halfWidth, position.y + halfHeight);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMissionMessage() {
    const width = Math.min(580, Math.max(290, ctx.measureText(message).width + 44));
    const x = (WIDTH - width) / 2;
    ctx.fillStyle = "rgba(12, 34, 39, 0.8)";
    ctx.beginPath();
    ctx.roundRect(x, 490, width, 32, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(214, 230, 202, 0.18)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = state === "crashed" || state === "time-expired"
      ? "#ffd0a1"
      : state === "complete"
        ? "#c9efbc"
        : "#dce9d7";
    ctx.font = "bold 9px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(message.toUpperCase(), WIDTH / 2, 510);
    ctx.textAlign = "left";

    if (state === "landed" && activePad.type === "rescue" && survivorObjects[pads.indexOf(activePad)].remaining > 0) {
      const progress = Math.min(1, extractionProgress / 1.15);
      ctx.fillStyle = "rgba(15, 41, 42, 0.75)";
      ctx.fillRect(helicopter.x - 24, helicopter.y - 35, 48, 4);
      ctx.fillStyle = "#bcebb8";
      ctx.fillRect(helicopter.x - 24, helicopter.y - 35, 48 * progress, 4);
    }
  }

  function drawParticles() {
    particles.forEach((particle) => {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawLandscape();
    drawStageTracks();
    pads.forEach(drawPad);
    drawProgress();
    drawParticles();
    drawHelicopter();
    drawFeedback();
    drawFirstHint();
    drawMissionMessage();
  }

  function canvasPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) {
      throw new Error("Highwater cannot map pointer input from an empty canvas.");
    }
    return {
      x: Math.max(0, Math.min(WIDTH, (event.clientX - bounds.left) * WIDTH / bounds.width)),
      y: Math.max(0, Math.min(HEIGHT, (event.clientY - bounds.top) * HEIGHT / bounds.height))
    };
  }

  function frame(time) {
    const dt = lastFrameTime ? Math.min((time - lastFrameTime) / 1000, 0.035) : 0;
    lastFrameTime = time;
    update(dt);
    draw();
    window.requestAnimationFrame(frame);
  }

  startButton.addEventListener("click", () => {
    unlockAudioFromInput();
    if (state !== "briefing") {
      resetMission();
      startMission();
      return;
    }
    startMission();
  });

  resetButton.addEventListener("click", () => {
    unlockAudioFromInput();
    resetMission();
  });
  soundToggle.addEventListener("click", toggleSound);
  nextButton.addEventListener("click", () => {
    unlockAudioFromInput();
    if (currentLevelNumber !== 1 || state !== "complete") return;
    setLevelConfiguration(2);
    startMission();
  });
  playAgainButton.addEventListener("click", () => {
    unlockAudioFromInput();
    if (currentLevelNumber !== 2 || !missionResult) return;
    setLevelConfiguration(1);
    resetMission();
  });

  pointerButtons.forEach((button) => {
    const action = button.dataset.action;
    const sourceFor = (event) => `pointer:${event.pointerId}`;
    button.addEventListener("pointerdown", (event) => {
      unlockAudioFromInput();
      event.preventDefault();
      if (button.setPointerCapture) button.setPointerCapture(event.pointerId);
      setAction(action, sourceFor(event), true);
    });
    const releasePointer = (event) => setAction(action, sourceFor(event), false);
    button.addEventListener("pointerup", releasePointer);
    button.addEventListener("pointercancel", releasePointer);
    button.addEventListener("lostpointercapture", releasePointer);
  });

  canvas.addEventListener("pointerup", (event) => {
    unlockAudioFromInput();
    const point = canvasPoint(event);
    const survivorIndex = survivorObjects.findIndex((object) => containsPoint(object, point));
    const index = survivorIndex >= 0
      ? survivorIndex
      : landingObjects.findIndex((object) => containsPoint(object, point));
    if (index < 0) return;
    setWaypoint(index);
    const pad = pads[index];
    message = survivorObjects[index].state === "completed"
      ? `${pad.name} · SITE COMPLETE`
      : `WAYPOINT SET · ${pad.name}`;
  });

  window.addEventListener("keydown", (event) => {
    unlockAudioFromInput();
    const key = event.key.toLowerCase();
    if (key === "r") {
      resetMission();
      return;
    }
    const action = KEY_ACTIONS.get(key);
    if (action) {
      event.preventDefault();
      setAction(action, `key:${key}`, true);
    }
    if (state === "briefing" && (key === " " || key === "enter")) startMission();
  });

  window.addEventListener("keyup", (event) => {
    const key = event.key.toLowerCase();
    const action = KEY_ACTIONS.get(key);
    if (action) setAction(action, `key:${key}`, false);
  });

  window.addEventListener("blur", clearHeldInputs);

  updateCueReadout();
  draw();
  window.requestAnimationFrame(frame);
})();
