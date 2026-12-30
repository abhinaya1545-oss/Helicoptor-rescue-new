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

Level 2's additional rules are stored separately from Level 1 in
`LEVEL_TWO_CONSTRAINTS`: a 60-second countdown and three horizontal moving-deck
tracks. The base stays fixed. The deck positions and survivor markers shift
together; a landed helicopter rides its deck. The existing `E` hold-to-extract
action is unchanged. Pickup still requires a valid marked-pad landing with the
helicopter fully inside the current pad bounds and a safe touchdown speed
relative to that deck (under 82 px/s horizontally and 75 px/s vertically).
Invalid contact reports why pickup is blocked.

The Next button appeared only after the Level 1 win. Entering Level 2 reset
held keys, extraction progress, particles, timer, and stage phase.

| Leg | Flight input frames | Landing | Extraction input | Result |
| --- | ---: | --- | ---: | --- |
| Rescue A | 252 | Safe moving-deck landing at x=315.34 | Hold `E`, 69 frames | 1/4 rescued |
| Rescue B | 262 | Safe moving-deck landing at x=582.85 | Hold `E`, 138 frames | 3/4 rescued |
| Rescue C | 254 | Safe moving-deck landing at x=822.14 | Hold `E`, 69 frames | 4/4 rescued |
| Return to base | 406 | Safe landing at x=89.39 | — | `MISSION COMPLETE` at 24.3 seconds |

Two incorrect-approach cases verified the new constraints. At one second into
Level 2, the old fixed Rescue A target x=350 was left behind by its deck at
x=382.96; touchdown showed `PICKUP BLOCKED · OUTSIDE MARKED PAD`, and holding
`E` credited nobody. A touchdown at the moving deck with 100 px/s relative
horizontal speed showed `PICKUP BLOCKED · HORIZONTAL SPEED`, also without
crediting survivors. Letting the timer run out produced `TIME EXPIRED` at
60 seconds, and Retry restored Level 2's initial layout and timer.

The full winning routes and timeout case were replayed against the actual game
keyboard handlers and 60 Hz update function in Node. Landing-failure cases set
the approach position and velocity in the test harness, then exercised the
normal collision and extraction rules.
