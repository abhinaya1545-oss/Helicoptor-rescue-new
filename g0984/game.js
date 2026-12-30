(() => {
  "use strict";

  const canvas = document.getElementById("flight");
  const ctx = canvas.getContext("2d");
  const startButton = document.getElementById("start-button");
  const missionStatus = document.getElementById("mission-status");
  const briefingTitle = document.getElementById("briefing-title");
  const briefingCopy = document.getElementById("briefing-copy");

  if (!ctx) {
    throw new Error("Highwater could not initialize its 2D canvas.");
  }

  const WIDTH = 960;
  const HEIGHT = 540;
  const HELI_HALF_WIDTH = 23;
  const HELI_BOTTOM_OFFSET = 15;
  const GRAVITY = 250;
  const PAD_WIDTH = 96;
  const pads = [
    { x: 92, name: "BASE", type: "base", people: 0 },
    { x: 350, name: "ISLAND A", type: "rescue", people: 1 },
    { x: 604, name: "ISLAND B", type: "rescue", people: 2 },
    { x: 858, name: "ISLAND C", type: "rescue", people: 1 }
  ];

  const keys = new Set();
  const survivors = pads.map((pad) => pad.people);
  let state = "briefing";
  let helicopter = { x: pads[0].x, y: groundAt(pads[0].x) - HELI_BOTTOM_OFFSET, vx: 0, vy: 0, grounded: true, rotor: 0 };
  let rescued = 0;
  let extractionProgress = 0;
  let activePad = pads[0];
  let waypointIndex = 1;
  let message = "Click Start Rescue when ready";
  let previousTime = 0;
  let lastFrameTime = 0;
  let windPhase = 0;
  let particles = [];

  function groundAt(x) {
    for (const pad of pads) {
      if (Math.abs(x - pad.x) <= PAD_WIDTH / 2) return 432;
    }
    return 432 + 34 * Math.sin(x * 0.0082 + 0.6) + 18 * Math.sin(x * 0.0205 + 1.7);
  }

  function startMission() {
    if (state === "flying" || state === "landed") {
      resetMission();
      return;
    }
    resetMission();
    state = "flying";
    helicopter.grounded = true;
    message = "Lift off · land gently beside the marked survivors";
    missionStatus.textContent = "AIRBORNE";
    briefingTitle.textContent = "Rescue in progress";
    briefingCopy.textContent = "Land on an island pad, then hold E until each survivor is aboard. Return to the red base pad.";
    startButton.textContent = "Restart mission";
  }

  function resetMission() {
    state = "briefing";
    helicopter = { x: pads[0].x, y: groundAt(pads[0].x) - HELI_BOTTOM_OFFSET, vx: 0, vy: 0, grounded: true, rotor: 0 };
    rescued = 0;
    for (let i = 0; i < pads.length; i += 1) survivors[i] = pads[i].people;
    extractionProgress = 0;
    activePad = pads[0];
    waypointIndex = 1;
    particles = [];
    message = "Click Start Rescue when ready";
    missionStatus.textContent = "AWAITING PILOT";
    briefingTitle.textContent = "Pilot briefing";
    briefingCopy.textContent = "Click a pad to set a waypoint. Land gently on an island, hold E to extract survivors, then return to the red base pad.";
    startButton.textContent = "Start rescue";
  }

  function nearestPad(x) {
    let closest = null;
    for (const pad of pads) {
      if (Math.abs(x - pad.x) <= PAD_WIDTH / 2 - 5) {
        closest = pad;
        break;
      }
    }
    return closest;
  }

  function crash() {
    state = "crashed";
    helicopter.grounded = false;
    helicopter.vx = 0;
    helicopter.vy = 0;
    missionStatus.textContent = "AIRCRAFT DOWN";
    briefingTitle.textContent = "Hard landing";
    briefingCopy.textContent = "The aircraft needs a restart. Keep your horizontal drift down and touch down softly on a marked pad.";
    message = "HARD LANDING · RESTART THE MISSION";
    startButton.textContent = "Try again";
    createBurst(helicopter.x, helicopter.y, "#ffbd73", 24);
  }

  function land(pad) {
    helicopter.grounded = true;
    helicopter.y = groundAt(helicopter.x) - HELI_BOTTOM_OFFSET;
    helicopter.vx = 0;
    helicopter.vy = 0;
    activePad = pad;
    extractionProgress = 0;
    if (pad.type === "rescue" && survivors[pads.indexOf(pad)] > 0) {
      state = "landed";
      missionStatus.textContent = "ON THE GROUND";
      message = `ISLAND LANDING · HOLD E TO EXTRACT ${survivors[pads.indexOf(pad)]}`;
      briefingTitle.textContent = `${survivors[pads.indexOf(pad)]} survivor${survivors[pads.indexOf(pad)] > 1 ? "s" : ""} waiting`;
      briefingCopy.textContent = "Keep the helicopter settled and hold E to bring everyone aboard. Lift off with ↑ when ready.";
    } else {
      state = "landed";
      missionStatus.textContent = pad.type === "base" && rescued === totalSurvivors() ? "MISSION COMPLETE" : "ON THE GROUND";
      if (pad.type === "base" && rescued === totalSurvivors()) {
        state = "complete";
        message = "ALL SURVIVORS HOME · MISSION COMPLETE";
        briefingTitle.textContent = "Everyone is safe";
        briefingCopy.textContent = "Rescue complete. You brought every survivor back to the coastal response base.";
        startButton.textContent = "Fly again";
      } else if (pad.type === "base") {
        message = `BASE SECURE · ${totalSurvivors() - rescued} SURVIVOR${totalSurvivors() - rescued === 1 ? "" : "S"} STILL OUT THERE`;
        briefingTitle.textContent = "Base landing";
        briefingCopy.textContent = "The rescue is not finished yet. Lift off and check the remaining island pads.";
      } else {
        message = "PAD SECURE · LIFT OFF WHEN READY";
        briefingTitle.textContent = "Island pad secure";
        briefingCopy.textContent = "No survivors remain at this site. Lift off and continue to the next marked island.";
      }
    }
  }

  function totalSurvivors() {
    return pads.reduce((total, pad) => total + pad.people, 0);
  }

  function extract(dt) {
    if (state !== "landed" || activePad.type !== "rescue" || !keys.has("e")) {
      extractionProgress = Math.max(0, extractionProgress - dt * 0.45);
      return;
    }
    const padIndex = pads.indexOf(activePad);
    if (survivors[padIndex] <= 0) return;
    extractionProgress += dt;
    if (extractionProgress >= 1.15) {
      extractionProgress = 0;
      survivors[padIndex] -= 1;
      rescued += 1;
      createBurst(helicopter.x, helicopter.y - 20, "#b8f1c8", 14);
      if (survivors[padIndex] === 0) {
        message = `SURVIVORS SECURE · ${rescued} / ${totalSurvivors()} ABOARD`;
        briefingTitle.textContent = "Site cleared";
        briefingCopy.textContent = "Everyone here is aboard. Lift off and follow the flare to the next island.";
        missionStatus.textContent = "SITE CLEARED";
      } else {
        message = `EXTRACTING · ${survivors[padIndex]} REMAIN`;
        briefingTitle.textContent = `${survivors[padIndex]} survivor${survivors[padIndex] > 1 ? "s" : ""} still waiting`;
      }
    }
  }

  function update(dt) {
    windPhase += dt;
    helicopter.rotor += dt * (helicopter.grounded ? 11 : 28);
    updateParticles(dt);
    if (state !== "flying" && state !== "landed") return;
    extract(dt);
    if (state !== "flying" && state !== "landed") return;

    if (helicopter.grounded) {
      if (keys.has("arrowup") || keys.has("w")) {
        helicopter.grounded = false;
        helicopter.vy = -118;
        helicopter.vx *= 0.5;
        state = "flying";
        missionStatus.textContent = "AIRBORNE";
        message = "IN FLIGHT · APPROACH THE NEXT PAD SLOWLY";
        briefingTitle.textContent = "Rescue in progress";
        briefingCopy.textContent = "Click a pad to set a waypoint. Steer with ← and →, adjust height with ↑ and ↓. Approach slowly before landing.";
        startButton.textContent = "Restart mission";
      }
      return;
    }

    const thrust = keys.has("arrowup") || keys.has("w");
    const descend = keys.has("arrowdown") || keys.has("s");
    const left = keys.has("arrowleft") || keys.has("a");
    const right = keys.has("arrowright") || keys.has("d");
    const wind = Math.sin(windPhase * 0.65) * 10;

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
      const pad = nearestPad(helicopter.x);
      if (pad && Math.abs(helicopter.vx) < 82 && Math.abs(helicopter.vy) < 75) {
        land(pad);
      } else {
        crash();
      }
    } else if (newBottom > ground + 8) {
      crash();
    }

    if (helicopter.y < 68) {
      helicopter.y = 68;
      helicopter.vy = Math.max(0, helicopter.vy);
    }
  }

  function createBurst(x, y, color, count) {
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

  function drawCloud(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = "rgba(244, 250, 234, 0.64)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 40, 12, 0, 0, Math.PI * 2);
    ctx.ellipse(-18, 3, 18, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(2, -2, 22, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(24, 5, 17, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLandscape() {
    const sky = ctx.createLinearGradient(0, 0, 0, 432);
    sky.addColorStop(0, "#83b5c2");
    sky.addColorStop(0.6, "#b9d4c8");
    sky.addColorStop(1, "#e1ddba");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "rgba(255, 232, 173, 0.8)";
    ctx.beginPath();
    ctx.arc(810, 118, 39, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 243, 203, 0.15)";
    ctx.beginPath();
    ctx.arc(810, 118, 57, 0, Math.PI * 2);
    ctx.fill();

    drawCloud(200, 125, 0.8);
    drawCloud(546, 77, 0.56);
    drawCloud(900, 215, 0.5);

    ctx.fillStyle = "#829d93";
    ctx.beginPath();
    ctx.moveTo(0, 354);
    ctx.lineTo(115, 214);
    ctx.lineTo(210, 337);
    ctx.lineTo(331, 184);
    ctx.lineTo(466, 357);
    ctx.lineTo(603, 224);
    ctx.lineTo(748, 352);
    ctx.lineTo(876, 200);
    ctx.lineTo(960, 310);
    ctx.lineTo(960, 432);
    ctx.lineTo(0, 432);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#9db4a0";
    ctx.beginPath();
    ctx.moveTo(0, 378);
    ctx.lineTo(141, 283);
    ctx.lineTo(241, 386);
    ctx.lineTo(382, 250);
    ctx.lineTo(532, 399);
    ctx.lineTo(674, 280);
    ctx.lineTo(810, 395);
    ctx.lineTo(929, 273);
    ctx.lineTo(960, 309);
    ctx.lineTo(960, 432);
    ctx.lineTo(0, 432);
    ctx.closePath();
    ctx.fill();

    const water = ctx.createLinearGradient(0, 350, 0, 440);
    water.addColorStop(0, "#719d92");
    water.addColorStop(1, "#457e80");
    ctx.fillStyle = water;
    ctx.fillRect(0, 350, WIDTH, 90);
    for (let i = 0; i < 11; i += 1) {
      const y = 360 + i * 6;
      ctx.beginPath();
      ctx.moveTo((i * 73 + windPhase * 18) % 120, y);
      ctx.bezierCurveTo(240, y - 3, 570, y + 3, 960, y - 2);
      ctx.strokeStyle = i % 3 === 0 ? "rgba(216, 238, 210, 0.22)" : "rgba(213, 235, 212, 0.11)";
      ctx.lineWidth = i % 3 === 0 ? 2 : 1;
      ctx.stroke();
    }

    const ground = ctx.createLinearGradient(0, 470, 0, 560);
    ground.addColorStop(0, "#8d9a69");
    ground.addColorStop(1, "#596d50");
    ctx.beginPath();
    ctx.moveTo(0, groundAt(0));
    for (let x = 0; x <= WIDTH; x += 8) ctx.lineTo(x, groundAt(x));
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fillStyle = ground;
    ctx.fill();

    ctx.fillStyle = "rgba(218, 210, 156, 0.42)";
    ctx.fillRect(0, 432, WIDTH, 1);
    drawTrees();
  }

  function drawTrees() {
    const trees = [18, 148, 193, 258, 479, 520, 731, 771, 929, 949];
    trees.forEach((x, index) => {
      const y = groundAt(x);
      if (nearestPad(x)) return;
      const h = 22 + (index % 3) * 6;
      ctx.fillStyle = "#5b6449";
      ctx.fillRect(x - 2, y - h * 0.35, 4, h * 0.45);
      ctx.fillStyle = index % 2 ? "#526d55" : "#617952";
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.lineTo(x - 12, y - h * 0.2);
      ctx.lineTo(x + 12, y - h * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, y - h * 0.76);
      ctx.lineTo(x - 10, y - h * 0.05);
      ctx.lineTo(x + 10, y - h * 0.05);
      ctx.closePath();
      ctx.fill();
    });
  }

  function drawPad(pad, index) {
    const y = groundAt(pad.x);
    const isBase = pad.type === "base";
    const hasSurvivors = survivors[index] > 0;
    if (waypointIndex === index) {
      ctx.strokeStyle = "rgba(248, 241, 190, 0.88)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pad.x, y - 40, 15 + Math.sin(windPhase * 2) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#f6edb8";
      ctx.font = "bold 7px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("WAYPOINT", pad.x, y - 61);
      ctx.textAlign = "left";
    }
    ctx.fillStyle = isBase ? "rgba(220, 115, 95, 0.3)" : "rgba(239, 226, 164, 0.22)";
    ctx.fillRect(pad.x - PAD_WIDTH / 2, y - 5, PAD_WIDTH, 10);
    ctx.strokeStyle = isBase ? "#e78b73" : "#e6d98d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad.x - PAD_WIDTH / 2, y - 4);
    ctx.lineTo(pad.x + PAD_WIDTH / 2, y - 4);
    ctx.stroke();
    ctx.fillStyle = isBase ? "#e78b73" : "#f2e7ac";
    ctx.font = "bold 8px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(pad.name, pad.x, y + 21);
    ctx.textAlign = "left";
    if (hasSurvivors) {
      ctx.fillStyle = "rgba(243, 207, 116, 0.16)";
      ctx.beginPath();
      ctx.arc(pad.x, y - 18, 18 + Math.sin(windPhase * 2 + index) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4d184";
      ctx.font = "bold 9px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`SOS ×${survivors[index]}`, pad.x, y - 31);
      ctx.textAlign = "left";
      const count = survivors[index];
      if (count === 1) {
        drawPerson(pad.x, y - 15);
      } else {
        drawPerson(pad.x - 8, y - 15);
        drawPerson(pad.x + 8, y - 15);
      }
    } else if (!isBase && pads.indexOf(pad) < pads.length) {
      ctx.fillStyle = "rgba(213, 232, 191, 0.74)";
      ctx.font = "7px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("CLEAR", pad.x, y - 15);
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

    ctx.fillStyle = "#d99b58";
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
    ctx.fillStyle = "rgba(13, 37, 42, 0.73)";
    ctx.beginPath();
    ctx.roundRect(x, y, 208, 68, 9);
    ctx.fill();
    ctx.fillStyle = "#e8f0df";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("SURVIVORS", x + 13, y + 19);
    ctx.fillStyle = "#a2b9a9";
    ctx.font = "9px Consolas, monospace";
    ctx.fillText("ABOARD", x + 13, y + 41);
    ctx.fillStyle = "#e8c67e";
    ctx.font = "bold 16px 'Segoe UI', sans-serif";
    ctx.fillText(`${rescued} / ${totalSurvivors()}`, x + 73, y + 44);

    for (let i = 0; i < totalSurvivors(); i += 1) {
      ctx.beginPath();
      ctx.arc(x + 157 + (i % 4) * 11, y + 31 + Math.floor(i / 4) * 11, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = i < rescued ? "#a5e3b1" : "rgba(224, 235, 214, 0.28)";
      ctx.fill();
    }
    ctx.fillStyle = "rgba(13, 37, 42, 0.67)";
    ctx.beginPath();
    ctx.roundRect(WIDTH - 238, y, 213, 47, 9);
    ctx.fill();
    ctx.fillStyle = "#b5caba";
    ctx.font = "9px Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillText("WIND", WIDTH - 208, y + 18);
    const windStrength = Math.round(Math.abs(Math.sin(windPhase * 0.65) * 10) / 10 * 100);
    ctx.fillStyle = windStrength > 65 ? "#f2c37c" : "#9edbb0";
    ctx.fillText(`${windStrength}%  ↗`, WIDTH - 39, y + 18);
    ctx.strokeStyle = "rgba(222, 237, 220, 0.24)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(WIDTH - 208, y + 31);
    ctx.lineTo(WIDTH - 42, y + 31);
    ctx.stroke();
    ctx.strokeStyle = windStrength > 65 ? "#e3b77b" : "#9fdbb0";
    ctx.beginPath();
    ctx.moveTo(WIDTH - 208, y + 31);
    ctx.lineTo(WIDTH - 208 + 1.66 * windStrength, y + 31);
    ctx.stroke();
    ctx.textAlign = "left";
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
    ctx.fillStyle = state === "crashed" ? "#ffd0a1" : state === "complete" ? "#c9efbc" : "#dce9d7";
    ctx.font = "bold 9px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(message.toUpperCase(), WIDTH / 2, 510);
    ctx.textAlign = "left";

    if (state === "landed" && activePad.type === "rescue" && survivors[pads.indexOf(activePad)] > 0) {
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
    pads.forEach(drawPad);
    drawProgress();
    drawParticles();
    drawHelicopter();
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
    if (state !== "briefing") {
      resetMission();
      startMission();
      return;
    }
    startMission();
  });

  canvas.addEventListener("pointerup", (event) => {
    const point = canvasPoint(event);
    const index = pads.findIndex((pad) =>
      Math.abs(point.x - pad.x) <= PAD_WIDTH / 2 &&
      Math.abs(point.y - groundAt(pad.x)) <= 48
    );
    if (index < 0) return;
    waypointIndex = index;
    const pad = pads[index];
    message = `WAYPOINT SET · ${pad.name}`;
  });

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    keys.add(key);
    if (state === "briefing" && (key === " " || key === "enter")) startMission();
  });

  window.addEventListener("keyup", (event) => {
    keys.delete(event.key.toLowerCase());
  });

  window.addEventListener("blur", () => keys.clear());

  draw();
  window.requestAnimationFrame(frame);
})();
