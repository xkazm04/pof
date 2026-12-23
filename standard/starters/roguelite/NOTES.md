# Development notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## The run

Foxfire Shrine is a `roguelite` starter for `web-action`. The first screen is playable. The first movement or dash starts the action, so a player can read the controls safely. Aiming is automatic to keep movement, positioning and timing usable with one thumb. A second thumb can trigger the sword.

Each of the three courtyards teaches a pattern. Imps charge down a lane. Lanterns aim a fan of shots. Blue oni leap to a marked spot. The Ash Shogun combines those attacks, then summons a wall of fire. A dash can turn several shots back in one slow-motion counter. The last sword flash releases the sun spirit.

Each clear offers one offensive, one dash and one support blessing. The three drafts show all nine without repeats. Runs vary the offers and later spawn positions. Starting again rolls a fresh seed and clears every upgrade. Runs are self-contained and use no account, downloads or stored progress.

## Engine use and gaps

- `main.ts` uses the host handshake and lifecycle, the core fixed 60 Hz stepper and a run-specific random sequence. `run.ts`, `rules.ts` and `foes.ts` also work without a browser. `window.__game.state()` reports room, health, mode, choices, boss, shots, seed, combat time and renderer statistics in the game frame.
- `scene.ts` submits five ordered layers and pooled sprite slots through engine-render to engine-pixi. `layout.ts` turns positions, input and attack vectors together on portrait screens. The paintings have dedicated tall versions. See [ART.md](ART.md) for every file and its original generation prompt.
- The sprite scene has no live text, accessible buttons or continuous vector drawing. The HUD, menus and pooled floating numbers use HTML and CSS. `textures.ts` makes reusable white masks with canvas 2D once during load. Pixi draws and colors the effects, telegraphs and particles.
- Engine-input handles named key actions, filtering and the 120 ms dash buffer. Tap regions do not give continuous steering coordinates. `controls.ts` adds pointer capture for destinations and a floating touch stick, and feeds the sword press into the same action buffer.
- `audio.ts` uses Web Audio oscillators for short, local cues. The rendering and input packages do not synthesize these tones. Visual signals carry the same information. The M key or speaker icon toggles sound.
- The player sandbox disallows taking focus on load. A click inside the arena or Tab focuses the frame. Fighting pauses on blur, including when a room transition finishes in the background.

## Checks

From the workspace root, run the following with Node 24 or newer.

```sh
node tools/check.mjs game --genre roguelite
node --test game/test/run.test.mjs
node game/test/balance.mjs 100
node poof/standard/packages/engine-play/src/cli.ts game --port 4615
```

The combat tests cover idle safety, first movement, dash protection, wide and tall destinations, the draft, healing, ward cooldown, split shots, the spirit cub, wall telegraphs, chained returns, simultaneous impacts and both outcomes. The balance check used 100 simulated runs for each of the 27 sequences of card slots. It alternated walking and dashing along loops, circles and zigzags, with two seconds to pick a blessing. The 2,653 wins had a median length of 88 seconds and a 95th percentile of 114. One took 121 seconds. The 47 losses and 2,653 wins reflect these scripted movement patterns. Human play will vary.

### Reproducing the browser checks

`tools/shot.mjs` clicks the middle of the frame to give it focus. Run it at 1280 × 720 with the player above. The outer player normally polls a separate optional AI bridge on port 47321. Without a local bridge, Chromium can report that refused connection as an anonymous console error. For the captures I used the player's `bridge` URL option with an offline, unpaired status. This only changes the host's status check. The starter, player code and screenshot tool were unmodified for the runs.

```powershell
$url = 'http://127.0.0.1:4615/?bridge=data%3Aapplication%2Fjson%2C%7B%22pof%22%3A%22pof.bridge%2F1%22%2C%22version%22%3A%221.0.0%22%2C%22providers%22%3A%5B%5D%2C%22paired%22%3Afalse%7D%23'
node tools/shot.mjs --url $url --at 1.5 --out game/.qa/before
```

The inputs below are seconds after ready. To reproduce them, give `--keys` a comma-separated series of `code@start:duration` entries. The direction cycle begins at 0.30 s. Hold right for 1.60 s, down for 1.35 s, left for 1.60 s and up for 1.35 s. Repeat every 5.90 s. Stop starting new moves at the cutoff. The card presses last 0.09 s each. A new seed can change the times and outcome.

| Run | Keys | Observed result |
| --- | --- | --- |
| Victory | Cycle `KeyD KeyS KeyA KeyW` until 86 s. Send `Digit1` every second from 18 through 72 s. Press `Space` for 0.09 s at 1.4, 3.9, 8.2, 27 and 45 s. | Seed 1807344871. Thunderbolt, Gale Fan, Twin Flames. 31 foes, 5 hearts, 61.32 s of combat. Ready in 1.1 s, 60 fps and no page errors. |
| Defeat | Cycle `ArrowRight ArrowDown ArrowLeft ArrowUp` until 64 s, then stand still. Send `Digit2` every 1.5 s from 18 through 84 s. | Seed 4120581786. Jade Edge, Wind Step. The last lantern in Winter Bell took the sixth heart after 29 kills and 70.63 s of combat. Ready in 1.1 s, 60 fps and no page errors. |

The final check repeated the victory inputs on seed 3658878452. It was ready in 1.2 s, cleared all three rooms, took Gale Fan, Twin Flames and Thunderbolt, then won with 5 hearts after 62.03 s of combat. The shot tool exited 0 with no page errors, 60 fps and a 16.7 ms 95th percentile frame time. Vite logged a pre-transform miss for `/game/main.ts` at startup, but the game loaded and ran through the ending. The captures in `.qa/final/` follow the run from `t0.2.png` through the victory panel in `t075.png`.

Separate Chromium checks covered keyboard, mouse, emulated two-thumb controls, boss counters, pausing during a room change, rotating mid-run and restarting with no inherited upgrades. On a landscape phone the sword button fades over the fox and stays tappable. Phone checks used emulation.

### Theme reload

I took the same 1.5 s screenshot twice, changing exactly three values between loads. The portrait label, the orbiting flames and the number of hearts changed on screen. The frame reported the following values.

| Key | Before | After | Frame state |
| --- | --- | --- | --- |
| `names.hero` | Kohaku | Mochi | `hero` |
| `palette.fire` | `#44fff4` | `#ff64ef` | `fire` |
| `hero.hearts` | 6 | 4 | `hp` and `maxHp` |

I restored the original theme and verified its Git hash. In the development workspace the local proof files are `.qa/before/t1.5.png`, `.qa/after/t1.5.png`, `.qa/win/t064.png` (fire wall), `.qa/win/t075.png` and `.qa/loss/t083.png`. Captures stay out of the starter shipped to players.

## If I continued

I would playtest how quickly a new player discovers the return mechanic, especially on smaller phones. I'd also try an optional second guardian pattern for repeat runs, keeping the three-room introduction intact.
