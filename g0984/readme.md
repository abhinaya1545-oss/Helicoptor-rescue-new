# Highwater — Level 1 Playthrough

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

The completion state showed all four survivors aboard, changed the button to
**Retry mission**, and froze elapsed time. Clicking **Retry mission** restored
the opening briefing, survivor counts, waypoint, helicopter position, and
elapsed time.

No Level 2 content was added.
