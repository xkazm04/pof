# Reshape Lantern Leap

Open the game first. Ask what the player would like to change about the hero, destination, look, challenge or special move. Edit [theme.json](theme.json) and reload. The same file drives the scene, portrait, prompts, HUD and results. All colours are six-digit hex strings.

## Hero and goal

| Wish | Edit |
| --- | --- |
| “Name the fox Pip.” | Set `names.hero` to `"Pip"`. A short name fits the heart display best. |
| “Make my fox blue with a pink scarf.” | Set `palette.fur` to `"#a8d7ff"` and `palette.scarf` to `"#fe5293"`. The scarf colour also changes the tips of the ears, tail and face markings. |
| “Give my game a title.” | Change `names.game` for the page and pause/results panels. Set `title` in `game.poof.json` for the outer player strip. Keep the starter manifest ID intact. |
| “Run to the Sun Shrine.” | Set `names.goal` to `"Sun Shrine"`. Omit the leading “the”. The gate art is in `art/gate.webp`. |
| “Bring 40 sparks to the gate.” | Set `names.pickup` to `"spark"`, `names.pickups` to `"sparks"` and `tuning.requiredFlames` to `40`. Zero makes pickups optional. Players who arrive short see a sealed gate ending. The shipped route has 108 floating pickups. Choose 100 to reward jumping over hazards. |
| “Use a different animal.” | With new artwork, replace `art/fox.webp` and update `fox`, `gallop` and `Art.icon` in `art.ts`. Anchors are measured from each frame's top left to the paws. Change the collision tolerances in `Run.move` and `Run.touches` only if the body size changes. |

## Look

| Wish | Edit |
| --- | --- |
| “Give the sky a lavender tint.” | Set `palette.background` to `"#e1caff"`. White preserves the painted skies. This tint multiplies the daylight and moonlit pictures. |
| “Use violet panels with mint lettering.” | Edit `palette.ink` and `palette.accent`. Pick a dark ink and a light accent. The brushstroke takes its colour from CSS. |
| “Make the pickups icy and dashes pink.” | Use `palette.flame` and `palette.trail`. Set `palette.heart` for the health gems. `paint` in `art.ts` preserves contour lines and highlights. |
| “Start at night.” | Set `twist.nightfall` to `0`. Set it to `1` for daylight throughout. A fraction such as `0.35` begins a sunset at 35% progress and finishes it over the next 20% of the course. |
| “Turn down the shake.” | Change `Stage.pulse` in `stage.ts`. The browser's reduced-motion preference already removes flashes and camera shake. |

## Difficulty

| Wish | Edit |
| --- | --- |
| “Give me more chances.” | Set `tuning.hearts` to a whole number from 1 to 6. The default is 4. Set `tuning.seconds` to a whole number for the countdown. A clean run takes around 61 seconds. |
| “Let me jump a little late.” | Increase `tuning.graceFrames` from 7 to 10. Each tick lasts 1/60 second. The separate eight-tick early input buffer is in `Run.step` in `run.ts`. |
| “Make taps reach higher.” | Raise `tuning.tapStrength` from 0.62 to 0.74. It caps the remaining upward speed after an early release as a fraction of launch speed. Mouse and touch keep a full jump on tap. |
| “Make the fox quicker.” | Raise `tuning.runSpeed` from 320 to 340 world pixels per second. Adjust `tuning.jumpSpeed` or `tuning.gravity` for jump height. Larger gravity shortens jumps. |
| “Let me dash farther.” | Change `tuning.dashLength` in pixels. Try 230. Duration is `DASH_FRAMES` in `run.ts`. Check the landings after a change. |
| “Shorten the journey or add a checkpoint.” | Edit the `route` rows in `level.ts`. A row is `[gap before, platform width, surface height from the top, optional kind]`. A rising step has a smaller height number. `lamp` adds a checkpoint, `wind` bridges the preceding void, and `mask` or `thorns` adds a hazard in the middle. Preserve the first and last rows. Try a width of 580 for a checkpoint and 820 for a hazard. |

## Twist and presets

| Wish | Edit |
| --- | --- |
| “Let pickups recharge my dash in the air.” | Enable `twist.flamesRefillDash`. The short cooldown still applies. |
| “Heal after six pickups.” | Set `twist.healEvery` to 6. Set it to 0 to disable healing. |
| “Speed up the wind rides.” | Raise `twist.windSpeed` above 950. Change the arc height in `windY` in `level.ts`. |
| “Start in easy mode.” | Set top-level `variant` to `"breeze"`. `"valley"` uses the base values, and `"night"` selects Midnight run. |
| “Add my own preset.” | Append an object with a unique `id`, short `label` and optional partial `palette`, `tuning` and `twist` sections to `variants`. `themeFor` in `theme.ts` merges these on top of the base. If a change seems missing, check whether the active variant overrides it. |

## Check the edit

Keep `format` equal to `pof.starter-theme/1`. From the game folder, run `node tests/run.ts` with Node 24. It plays both routes, prints a winning key sequence and checks movement, healing, failure, the pickup goal and the shipped presets. A deliberate redesign may need new timings. Try the first climb, the long gaps, the wind and the gate by hand. Check the HUD on a narrow phone, especially after renaming things.

For a quick reskin, try `names.hero` = `"Momo"`, `palette.scarf` = `"#008fba"` and `tuning.hearts` = `5` together in Maple Valley. The first screen should show a blue scarf on both the fox and portrait, Momo's name and five hearts. No art tools are needed.
