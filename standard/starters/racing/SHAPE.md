# Reshape Coast Rush

Let the player try a race first. Ask what they want to drive, what counts as a win, how the game should look, how hard it should feel and what surprise belongs on the final lap. Edit [theme.json](theme.json), reload the frame and try the same turn again.

Keep `format` at `pof.starter-theme/1`. Use numbers for tuning, booleans for switches and six-digit hex strings for colours. The game reads the file on each fresh load. All paths below start at its root unless a filename is given.

## Hero

| Wish | What to edit |
| --- | --- |
| Put my nickname on the car | Change `names.hero`. Three to five letters read well. The plate on both turning poses and the result change together. |
| Give me a green sports car | Set `palette.hero` to `#21eda7`. The paint and map dot change. Glass, white stripes and tail lights keep their detail. |
| Race my friends | Edit `names.rival1` and `names.rival2`, plus `palette.rival1` and `palette.rival2`. Rival 1 drives the wedge. Rival 2 drives the hatch. |
| Make my car quicker off the line | Raise `tuning.acceleration` from 64 to 74 km/h per second. Rivals use the same base. For a player-only head start change the recovery rate in `handle` in [race.ts](race.ts). |

## Goal

| Wish | What to edit |
| --- | --- |
| Race a single lap | Set `tuning.laps` to 1. This also makes every pad a final-lap pad. Use 3 for the standard 60–120 second session. |
| Let me win in second place | Set `tuning.winPlace` to 2. Keep it at 1 for a first-place finish. Both the goal and result use this rule. |
| Change the circuit name | Edit `names.track` for the map and result, and `names.game` for the gantry. Two short words fit well. The player strip separately uses `title` in [game.poof.json](game.poof.json), which Poof sets when copying. |
| Set a different last-place time limit | Change `tuning.finishGrace` from 18 to 26 seconds. This countdown starts when both rivals have crossed the line. Use 0 to end immediately. |

## Look

| Wish | What to edit |
| --- | --- |
| Race at sunset | Set `variant` to `sorbet`. Try `dusk` or return to `summer`. The selected item in `variants` overrides matching `palette` keys. |
| Make a new colour scheme | Copy a `variants` entry. Give it a unique `id`, a readable `label`, and the `palette` keys you want to override. Select the new id with `variant`. [theme.ts](theme.ts) resolves the selection. |
| Change the scoreboard | Change `palette.ink` for dark panel backgrounds and `palette.accent` for highlighted words, the start button and the dial. Keep strong contrast with white lettering. |
| Paint the track | Edit `palette.road`, `palette.grass` and `palette.curb`. [asphalt.ts](asphalt.ts) makes the surface at boot. |
| Change the sunlight | `palette.daylight` multiplies the scenery colours. Start at `#ffffff`. `palette.background` is the renderer's clear colour, normally covered by the panorama. |
| Recolour the boost | `palette.turbo` links the pads, charge bar, flames and sparks. Double-charge pads use `palette.accent`. `names.turbo` changes the label. Use a short word such as “Pulse”. |
| Reduce camera movement | Lower `tuning.shake` toward 0. The game also reads the browser's reduced-motion preference at startup. |

## Difficulty

| Wish | What to edit |
| --- | --- |
| Slow just the opponents | Lower `tuning.rivalPace` from 1.05 to 0.96. Try 1.08 for an expert race. It multiplies both rivals' target speeds. |
| Make the bends gentler | Lower `tuning.cornerPull` from 1 to 0.7. This changes outward drift without changing the route. |
| Make steering less twitchy | Try `tuning.steering` at 0.85. Raise toward 1.2 for quicker lane changes. |
| Forgive missed bends | Raise `tuning.offRoadSpeed` from 0.62 to 0.82. This is the speed limit on the shoulder as a fraction of normal top speed. |
| Make the whole race faster | `tuning.topSpeed` is the unboosted speed in km/h, initially 216. Both AI targets and the speed dial follow it. Check duration after a change. |
| Change how the rivals drive | In [race.ts](race.ts), `driveRival` contains both pace formulas, the passing line and the catch-up adjustment capped at ±0.04. |

## Twist

| Wish | What to edit |
| --- | --- |
| Flip every corner | Set `twist.mirror` to true. This reflects the track, signs, pads, map and corner pull. |
| Hide the rear-view mirror | Set `twist.rearView` to false. With it on, [rear.ts](rear.ts) shows nearby pursuers in a small convex mirror. |
| Get nitro only from pads | Set `twist.drafting` to false. With drafting on, `tuning.draftCharge` is the fraction of a tank earned per second in a slipstream. |
| Make the last lap ordinary | Set `twist.lastLapDouble` to false. Otherwise it doubles `tuning.padCharge`, normally 0.5. |
| Give me a longer boost | Increase `tuning.boostSeconds` from 2.2 to 3. `tuning.boostSpeed` is the top-speed multiplier during that burst. |
| Move a pickup | In [track.ts](track.ts), edit an entry in `pads`. The first number is metres from the line. The second runs from −1 at the left kerb to +1 at the right. Try ±0.45. |
| Reshape a corner | Move a pair in `points` in [track.ts](track.ts). Point zero is the line. Keep the loop clockwise, the grid straight, and avoid self-intersections. The minimap, road and chevrons follow the same curve. Inspect the bridge in `world.ts` after large changes. |

The art already contains the scenery and body shapes. To swap a prop, change its placements in `scenery` in [world.ts](world.ts) using the existing [art](art) pieces. New car silhouettes need matching straight and turning pictures, plate alignment in `paintwork` in [art.ts](art.ts) and exhaust alignment in [world.ts](world.ts). Different handling, a timed win or a fourth rival changes [race.ts](race.ts), [hud.ts](hud.ts) and the related copy.

## Check a remix

Try the three-edit example with `names.hero` set to `Miko`, `palette.hero` to `#21eda7` and `tuning.rivalPace` to 0.90. Reload. Look for the mint car, MIKO plate and slower pack. A change to race rules starts a new timing category. Restore the original values if this was only a test.

Run `node game/race.test.mjs` from the workspace for the original balance checks. If you intentionally change the target time or difficulty, review its win, loss and timing expectations. Run `node tools/check.mjs game --genre racing` before shipping. Keep pictures under 1.5 MB total in `art/` as WebP.
