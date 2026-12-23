# Jackshot development notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## The game

This is one Poof `web-action` arena shooter. The opening is playable as soon as the characters appear. Movement starts automatic fire. Holding aim gives a 22% rate bonus. All hazards have visual warnings, including expanding circles, muzzle lights and striped charge lanes.

The three waves last 16, 18 and 19 seconds. The first two lead to perk choices. At sundown King Clank drops into the arena. Breaking his shell clears the remaining shots and exposes a core that takes double damage during a wind-up. The boss has a 43-second limit. A charged dash fires 18 bouncing shots. Catch a volley mid-dash to send it back and earn a parry bonus.

The 28 original WebPs total 1,456,986 bytes. [ART.md](ART.md) records the prompts. [SHAPE.md](SHAPE.md) covers the alternative hero, gun, palettes, survival goal, healing dash and other edits.

## Engine integration and gaps

- [main.ts](main.ts) uses the Poof stepper, seeded randomness and host lifecycle. The best score uses host save slot `quick-1` under the copied manifest ID. Play never waits for a save. The game frame exposes `window.__game.ready` and `window.__game.state()`.
- [scene.ts](scene.ts) sends layered sprites, effects and a camera through `engine-render` and `engine-pixi`. [draw.ts](draw.ts) places them. [effects.ts](effects.ts) reuses a pool of 192 particles. The renderer accepts texture sources but lacks the immediate drawing commands needed for these shapes. [assets.ts](assets.ts) prepares masks, tints and small effect textures on detached canvases at load time.
- The scene lacks text layout and accessible buttons. [hud.ts](hud.ts), [index.html](index.html) and [game.css](game.css) keep copy, focusable controls and key hints in the DOM. Fonts are local. [audio.ts](audio.ts) synthesizes cues with Web Audio after a gesture.
- `engine-input` handles named actions and their edges. [controls.ts](controls.ts) adds continuous aim, pointer capture and separate finger IDs for simultaneous steering and dash. [arena.ts](arena.ts) and [robots.ts](robots.ts) contain the combat rules. No Poof source changes were needed.

## Reproducing the playtests

Launch the light player as in [README.md](README.md). These are headless Chromium results in the player at 1280 × 720. The screenshot tool clicks the center to focus and start. Times below come from the game clock. Wall-clock inputs can land a few frames apart on another machine.

| Run | Ready | Outcome | Score | Shared GPU |
| --- | --- | --- | --- | --- |
| Win | 1.4 s | 82.20 s, 106 kills, two hearts left | 67,200 | 60 fps, p95 16.7 ms |
| Loss | 1.1 s | 73.75 s, King Clank still had 7% armor | 49,600 | 60 fps, p95 16.8 ms |
| Final check | 1.2 s | Won at 81.63 s, 106 kills, three hearts left | 66,700 | 60 fps, p95 16.7 ms |

All three runs exited cleanly with no reported errors. For `node tools/shot.mjs`, use the player URL and these inputs relative to ready.

- **Win and final check** — `--at 1,5.25,17,22,32,41,52,66,69,74,78,83,89,94`. In `--keys`, repeat KeyD, KeyS, KeyA, KeyW starting at 0.10 seconds. Hold each for 1.53 seconds, 54 holds total. Add 21 Space taps of 0.12 seconds, starting at 5.00 and repeating every 3.80 seconds. Both perk timers choose the first card.
- **Loss and retry** — `--at 2,17,18.55,36,51,60,67,71,76,82,92,95.3 --click "785,448@18"`. Use the first 35 movement holds from the win with no dashes. The click chooses Big Heart. Stop moving at 53.65 seconds. Add `Enter@94:0.1,ArrowUp@94.5:0.35`. The last capture shows a fresh first wave and five hearts.
- **Theme proof** — `--at 1,5.5 --keys "Space@5.25:0.1"` before and after the three changes below. Both sessions loaded in 1.1 seconds and showed 10 kills and 4,000 points after the dash. The original theme is restored.

| Key | Before | After |
| --- | --- | --- |
| `palette.sand` | `#ffffff` | `#94dcff` |
| `names.hero` | Jack | Scout |
| `tuning.hearts` | 5 | 7 |

Local review captures are in `shots/final/`, excluded from the shipped starter. Compare `before.webp` and `after.webp` for the theme proof. The light player polls its optional Bridge even when the game doesn't use one. The first local test logged connection refusals from that poll. For clean captures I pointed the player at a loopback-only Bridge with no providers, pairings or allowed games, using `http://127.0.0.1:4610/?bridge=http://127.0.0.1:4611`. The starter makes no remote requests and runs without the Bridge.

## Further checks and next steps

- `node verify.ts` checks the current theme, buffered dash, damage protection, parrying and repeatable outcomes at three display rates in two orientations. It uses a fixed random sample to work without the player. Browser runs exercise the actual seeded sequence.
- Tested keyboard and mouse aiming, repeated right-click dashes with aim held, simulated two-finger touch, rotation, pause, mute, retry, all four perk pairs and high-score persistence after reload. Also played both presets, a survival round with healing, and a forced timeout with parrying disabled.
- Checked the opening, combat HUD, pause and perk cards at 24 viewport sizes in each of three configurations, including a wider fallback font and emulated touch. No remaining overlaps between the tested groups.
- Next I would test thumb reach and latency on physical phones. I'd also watch first-time players to see whether they discover the charged dash and exposed core without help. Repeating a simple clockwise route is effective against the current boss patterns.
