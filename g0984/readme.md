# Highwater — Level Playthroughs

Level 1 is an untimed rescue exercise. Extract all four survivors at Rescue A,
Rescue B, and Rescue C, then land safely at the red base. `R` and the reset
button restore the opening state.

## Verification

The local page was opened from a fresh load and showed `AWAITING PILOT`. The
browser page became unavailable after the Start button check, so the complete
playthrough below was replayed against `game.js` in Node. The replay used the
game's actual keyboard `keydown`/`keyup` handlers and update function at 60
frames per second; a read-only test hook observed state and canvas text.

| Check | Input | Observed result |
| --- | --- | --- |
| First hint | Click **Start rescue**, draw the next frame | `FIRST MOVE · ↑ LIFT OFF` is visible. |
| Wrong action | Hold `E` for 10 frames while still grounded | No survivors credited; first hint remains. |
| First lift | Tap `↑` for one frame | Aircraft lifts off and the first hint disappears. |
| Incorrect landing | Use `←`/`→` steering and `↑` altitude corrections toward x=170; hold `E` for 90 frames after landing | Lands on the training floor with `PICKUP BLOCKED · OUTSIDE MARKED PAD`; count stays 0/4. |
| Restart | Press `R` | Returns to the briefing with the helicopter at its opening position, 0/4 rescued, and elapsed time reset. |

## Winning sequence

For each flight leg, the replay corrected horizontal position with `←`/`→`
(including reverse input to brake) and used `↑` as needed to settle gently.
Frame counts are at 60 Hz. At each rescue site, `E` was held until the site's
survivors were aboard; `↑` then lifted off for the next leg.

| Leg | Flight input frames | Landing | Extraction input | Result |
| --- | ---: | --- | ---: | --- |
| Rescue A | 239 | Safe landing at x=353.01 | Hold `E`, 69 frames | 1/4 rescued |
| Rescue B | 237 | Safe landing at x=606.92 | Hold `E`, 138 frames | 3/4 rescued |
| Rescue C | 237 | Safe landing at x=860.86 | Hold `E`, 69 frames | 4/4 rescued |
| Return to base | 409 | Safe landing at x=89.11 | — | `MISSION COMPLETE` |

The Level 1 completion state showed all four survivors aboard, exposed
**Next level**, and froze elapsed time. The Level 1 pad positions remain
92, 350, 604, and 858 with no countdown.

## Level 2 rules and verification

Level 2's additional rules are stored in `LEVEL_CONFIGS[2].constraints`, separate
from Level 1: a 42-second countdown and three horizontal moving-deck
tracks, plus a repeating crosswind challenger: 2.5 seconds of warning, 1.5
seconds of active gust, and a 4-second recovery window. Active gusts add 105
px/s² of lateral acceleration, alternating direction each cycle. The base
stays fixed. Decks and survivor markers shift together; a landed helicopter
rides its deck. The existing `E` hold-to-extract action is unchanged. Pickup
still requires a valid marked-pad landing with the helicopter fully inside the
current pad bounds and a safe touchdown speed relative to that deck (under 82
px/s horizontally and 75 px/s vertically). Invalid contact reports why pickup
is blocked.

The Next button appeared only after the Level 1 win. Entering Level 2 reset
held keys, extraction progress, particles, timer, and stage phase.

| Leg | Flight input frames | Landing | Extraction input | Result |
| --- | ---: | --- | ---: | --- |
| Rescue A | 252 | Safe moving-deck landing at x=328.78 | Hold `E`, 69 frames | 1/4 rescued |
| Rescue B | 257 | Safe moving-deck landing at x=585.08 | Hold `E`, 138 frames | 3/4 rescued |
| Rescue C | 257 | Safe moving-deck landing at x=822.89 | Hold `E`, 69 frames | 4/4 rescued |
| Return to base | 448 | Safe landing at x=89.27 | — | `MISSION COMPLETE` at 25.02 seconds |

Warning, active, and recovery were exercised at 2.45, 2.51, and 4.01 seconds.
Holding left produced horizontal velocities of -9.32, -1.77, and -3.83 px/s,
respectively: the active rightward gust opposed the input, while the recovery
window restored normal steering. The canvas showed `GUST WARNING`,
`CROSSWIND ACTIVE`, and `RECOVERY WINDOW` for those phases.

Two incorrect-approach cases verified the landing gate. At one second into
Level 2, the old fixed Rescue A target x=350 was left behind by its deck at
x=382.96; touchdown showed `PICKUP BLOCKED · OUTSIDE MARKED PAD`, and holding
`E` credited nobody. A touchdown at the moving deck with 100 px/s relative
horizontal speed showed `PICKUP BLOCKED · HORIZONTAL SPEED`, also without
crediting survivors. Reset during the active-gust phase restored the opening
helicopter and deck positions, all four survivors, 0 elapsed time, cleared
inputs, and the initial warning. Letting the timer run out produced
`TIME EXPIRED` at the configured deadline; Retry restored the same Level 2
opening state.

## Timing tune

Only the Level 2 countdown was changed; moving-deck tracks, gust intervals,
wind force, controls, and the route stayed fixed. The same 60 Hz input replay
was run clean and with a 10-second delay before takeoff:

| Countdown | Clean result | 10-second delayed result |
| ---: | --- | --- |
| 60 seconds | Win at 25.02s | Win at 33.70s |
| 45 seconds | Win at 25.02s | Win at 33.70s |
| 42 seconds (final) | Win at 25.02s | Win at 33.70s |

The final 42-second setting leaves 16.98 seconds on the clean run and 8.30
seconds on the delayed run while keeping a repeatable win.

## Final-clear check

Level 2 records one final result only when all requirements pass together:
every survivor group is complete and the rescued count is 4/4, the helicopter
returns to the base after a safe marked-pad touchdown, and the 42-second
deadline has not expired. A safe contact elsewhere is not a win. An unsafe
contact still blocks pickup with its specific touchdown reason; a timed-out
run records `TIME EXPIRED`.

For the near-win test, the route rescued A and B (3/4), then made a safe base
landing. The game stayed playable and showed `OBJECTIVE INCOMPLETE` with
`RESCUE 1 MORE SURVIVOR`; it did not record a result. Continuing to C, rescuing
the last survivor, and returning to base produced one `MISSION COMPLETE`
result at 32.00 seconds. Further update frames did not add or replace a result.
Retry cleared that result and restored Level 2's opening briefing, 0/4 count,
base position, deck positions, warning phase, and 0:42 countdown.

The full winning routes and timeout case were replayed against the actual game
keyboard handlers and 60 Hz update function in Node. Landing-failure cases set
the approach position and velocity in the test harness, then exercised the
normal collision and extraction rules.

## Touchdown and extraction feedback

Accepted touchdown triggers a green outline using the landing pad's exact
collision rectangle. Each survivor pickup triggers the same success cue on the
survivor group's collision circle. Rejected off-pad and fast touchdowns show a
red crossed outline on the attempted collider and retain the specific
`PICKUP BLOCKED` reason; no survivor is credited. Feedback follows the live
object, so it remains aligned with a moving Level 2 deck. With
`prefers-reduced-motion: reduce`, outlines remain static and extraction
particles are skipped.

The interaction smoke test verified a safe pad outline at 96×24, a survivor
outline at radius 28 after extraction, off-pad and horizontal-speed invalid
cues, zero pickup credit for invalid contact, and reset clearing the cue.

## Web Audio cues

Short, synthesized Web Audio patterns distinguish accepted landings/extractions,
warnings, and mission completion. AudioContext is created or resumed only from
a user input; unsupported or blocked audio leaves the visual cues active. The
sound toggle mutes immediately, including tones already scheduled. A live cue
readout mirrors the event and mute state; the canvas retains its landing,
wind-warning, and completion messages and outlines.

The Node functional harness completed an extraction and victory while muted:
no audio context or tones were created, and the readout showed the muted
completion message. The audible mock verified the Level 2 gust warning,
accepted-action, blocked-touchdown, and completion patterns (2, 2, 2, and 3
tones), then confirmed mute stopped the nine scheduled tones. It also checked
audio stayed uninitialized before the first user click.

## Level transitions and replay

Start rescue begins the Level 1 tutorial. Its complete result reveals Next
level, which starts a clean Level 2 with its timer and moving decks reset.
Level 2 success or timeout reveals Play again; it returns to the Level 1
briefing with the tutorial setup restored. Retry mission and `R` reset the
current level, while Retry stage immediately starts that level over from its
opening state. Both levels keep the same landing-and-extraction objective.

The transition harness checked Level 1 start and win, Next level, Level 2 win
and timeout, current-stage retry, and Play again back to the tutorial. Three
additional full transition cycles left exactly one registered
`requestAnimationFrame` loop.
