# Implementation and checks

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

**Lantern Leap** is one side-scrolling level with 31 platforms, seven checkpoint lanterns, two wind crossings and a gate. The default run allows four hearts and 115 seconds of active play. The game waits on the opening platform until the first action. The valley darkens with progress and paper lanterns rise when the fox reaches the gate.

## Engine use and gaps

- `main.ts` takes fixed 60 Hz steps from `@pof-std/engine-core` and reports readiness and lifecycle to `@pof-std/engine-host`. The frame exposes `window.__game.ready` and `window.__game.state()`. The game doesn't call an AI provider.
- `controls.ts` uses `@pof-std/engine-input` for named key actions, filtering and the queue. The standard binding uses rectangles. DOM buttons feed the same core through pointer capture to support multiple thumbs and mouse click-to-run. `controls.ts` tracks held actions. `run.ts` owns jump grace, input buffers, one-way platforms, the wind path and checkpoint rules.
- `stage.ts` uses the command list and scene from `@pof-std/engine-render` and submits it to `@pof-std/engine-pixi`. `landscape.ts`, `world.ts` and `effects.ts` handle layers, animation, parallax, pooled particles, flashes and shake. The scene API has no text or accessible buttons, so the HUD uses HTML and CSS.
- Material tint affects a whole sprite. To recolour the fur and scarf separately, `art.ts` applies a small region-based colour pass to the generated images on load. The same renderer keeps the resulting pages for preset changes. Small canvas textures supply motion and lighting effects. See [ART.md](ART.md) for the asset list and generation prompts.
- `sound.ts` uses Web Audio for local, optional chimes. Visual feedback works with sound off. The game pauses when focus leaves the frame.

## Reproduce the checks

From the starter workspace, start the player with `node poof/standard/packages/engine-play/src/cli.ts game --port 4613`. Run `node tools/check.mjs game --genre platformer` and `node game/tests/run.ts`. The last command prints the winning key sequence on one line. The tests use normal movement inputs and include the higher route over the hazards.

The light player polls its own optional bridge even for games that never use AI. Without a bridge, the parent page can log a refused connection. For clean captures I used the supplied Poof Bridge on loopback with an in-memory device store, no providers, no pairing and no games enabled. This is only test infrastructure. To reproduce it, run the following in a second terminal and stop it with Ctrl+C after the captures.

```powershell
node --input-type=module -e "import {startBridgeServer, DeviceStore, memoryBackend, PairingCodes} from './poof/standard/packages/bridge/src/index.ts'; const bridge = await startBridgeServer({port:54613, devices:new DeviceStore(memoryBackend()), providers:[], pairing:new PairingCodes(),allowedGames:()=>[]}); console.log(bridge.urls); process.on('SIGINT',()=>bridge.close())"
```

These PowerShell commands drive the sandboxed game with the supplied capture tool. The long replay holds Right for 61.45 seconds, jumps near the edges, dashes 0.35 seconds after takeoff on wide gaps, and dashes directly into masks, thorns and feathers. If the machine stalls, wall-clock input times can drift relative to the simulation. The pure route check is deterministic.

```powershell
$url = 'http://127.0.0.1:4613/?bridge=http://127.0.0.1:54613'
$keys = (node game/tests/run.ts | Select-String '^ArrowRight@').Line
node tools/shot.mjs --url $url --at 2,21,45.8,61.5,64 --out game/.review/win --keys $keys
node tools/shot.mjs --url $url --at 2.4,9.5,11,12.5 --out game/.review/loss --keys "ArrowRight@0.5:8.3,Enter@10.5:0.1,KeyP@12:0.1"
```

- **Win** — ready in 1.1 s. The fox reached the gate after 60.87 s with 93 flames, four hearts and all seven checkpoints. The capture reported 60 fps, a 16.7 ms 95th-percentile frame interval and no errors.
- **Loss and restart** — walking into the first gap four times used all hearts. The game showed `lost` with `reason: fall`, Enter restored four hearts at the start, then P paused. The capture reported 60 fps and no errors.
- **Theme proof** — capture at 1 s using `--out game/.review/before`. Change only `palette.scarf` from `#f83323` to `#008fba`, `names.hero` from Yuzu to Momo and `tuning.hearts` from 4 to 5. Capture a reload with `--out game/.review/after`. The new scarf and portrait accents, name and fifth heart all appeared. The default file was restored. Screenshots are local review files, excluded from the copied starter.
- **Time limit** — press Right briefly to start, then stay still. After 115 s of active play the result is `lost` with `reason: time`. Waiting on the opening platform before the first action and pausing both preserve the clock.

## Additional browser playtests

The following checks used a local Chromium browser. Replays read the public position and issued ordinary keyboard, mouse or touch events. Phone sizes are emulated viewports.

| Playtest | Result |
| --- | --- |
| Mouse click-to-run, click Jump and Dash | Won in 62.72 s after one fall |
| Two simultaneous touches at 844 × 390 | Won in 64.38 s after two falls, four hearts at the gate |
| Two touches at 667 × 375, jump over hazards | Won in 70.13 s with 108 flames after taking a hit from thorns |
| Keyboard, 75 ms jump taps | Won in 60.88 s with 93 flames |
| Reduced motion, three deliberate falls | Won in 79.85 s and recovered all three hearts |
| Midnight run, dash through hazards | Won in 60.88 s with both hearts |
| Change the goal to 100 embers at the Star Shrine | The dash route with 93 left the gate sealed. Jumping over all the hazards won with 108 on keyboard and in portrait touch mode. |

Tab, Enter and Space operated the menu. Switching focus away paused the game and cleared the held direction. After nine endings and preset switches on one page, the canvas count was still one. DOM node and listener counts stayed constant after the first three runs. Layout checks covered widths from 320 to 1920 pixels. A request trace during development occasionally showed a cancelled local Vite request for `zod.js`. Eight consecutive fresh loads fetched it successfully for both frames and were ready in under one second. There were no page or console errors in the final capture runs.

## Next playtest

Watch a first-time player approach the first 312-pixel gap. The jump and dash buttons now light up in sequence. Check that the player looks at the control in time and can repeat the move without help. Try the wind crossings on a physical phone, especially the reach from Jump to Dash.
