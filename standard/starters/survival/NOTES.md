# Survival implementation notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

Frostline is one original decision story. You have ten decisions, two crew members and three limited resources. The lookout offers a short-term supply gain or a flare for the final signal. A choice at the cabin door changes the price of following a trail. What you do with the sled changes who can be rescued.

## How it works

- `chapters.ts` contains the authored encounters, action prices and remembered choices. `story.ts` turns these into one `pof.decision-game/1` document via `@pof-std/story-engine`. The engine clamps counters, evaluates conditional lines, decides which actions to offer and follows the first matching outcome route.
- The UI displays all spoken lines for a decision together using `historyOf`. After each action a single routing screen checks for zero before the next scene. Meter previews come from trying the actual engine step on an immutable walk. The journal reads that same walk.
- The game frame tells `@pof-std/engine-host` it’s ready with the current manifest ID. It saves the names of the found endings in `auto-1`, never a run. The game uses no AI, analytics or remote assets.
- The page is the rendering surface for this framework. The built-in image generator produced the scenes, props, frame and brush edge. Sharp cropped and compressed the artwork as local WebPs. The title, controls, choices, all numbers and all story text are live. `cloth.ts` can tint the guide without new images. `weather.ts` adds local weather and choice effects.
- No engine changes were needed. The light player maps package roots only. Its story-engine entry exports the walk and history APIs. I ran the optional exhaustive search separately during development. The browser sandbox can block scripted focus on load, so the opening hint shows how to enter the game with Tab until the frame is focused.

## Reproduce the play checks

From the workspace root, start `node poof/standard/packages/engine-play/src/cli.ts game --port 4607`. Check the folder with `node tools/check.mjs game --genre survival`.

Use the digits in order, one choice per scene. All routes below use Standard with the original theme.

| Input | Result |
| --- | --- |
| `2132122321` | Room for One More. Save the flare and fire it over the lake. |
| `1121111111` | Room for One More. The dog finds the driver. |
| `1111311112` | A Second Flight. Leave the driver a meal. |
| `1111211112` | Three Aboard. Take the supplies instead. |
| `222` | The Empty Pot. Food hits zero. |
| `1211311121` | The Last Ember. Warmth runs out at the signal. |
| `13132` | Separate Tracks. Morale breaks. |

The test commands below use the local player. If running an isolated bridge, append `?bridge=http://127.0.0.1:PORT` to the URL with its actual port.

```sh
node tools/shot.mjs --url http://127.0.0.1:4607/ --at 2,12,26,40,54,70 --out game/.git/review/win --keys "Digit2@4:0.1,Digit1@11:0.1,Digit3@18:0.1,Digit2@25:0.1,Digit1@32:0.1,Digit2@39:0.1,Digit2@46:0.1,Digit3@53:0.1,Digit2@60:0.1,Digit1@67:0.1"
node tools/shot.mjs --url http://127.0.0.1:4607/ --at 2,9,38,64,76,79,82,88 --out game/.git/review/loss --click "250,600@5" --keys "Digit2@13:0.1,Digit1@21:0.1,Digit1@29:0.1,Digit3@37:0.1,Digit1@45:0.1,Digit1@53:0.1,Digit1@61:0.1,Digit2@69:0.1,Digit1@77:0.1,KeyJ@80:0.1,Escape@84:0.1,KeyR@86:0.1"
```

The win above uses `2132122321` for the flare and reunion. The loss opens the journal after the last signal, closes it and restarts. These coordinates assume the default 1280 × 720 player. Use any scratch output folder outside the starter when testing a copy without its own Git repository.

The dev player's own status strip polls the optional Poof Bridge. Without one, this version of Chromium logs a generic connection refusal even for a game with no AI. The captures used an unpaired loopback `@pof-std/bridge` with no providers, an empty in-memory device store and no allowed games. Only the player uses its status endpoint. The game frame loaded resources from the local dev player only.

## Verification

- The starter checker reported `contract: ok`. The nineteen files in `art/` total 1,487,000 bytes. Each of the ten decisions and six endings has a distinct panorama.
- A continuous `tools/shot.mjs` run on the default theme was ready in 1.1 seconds and finished with no errors at 60 fps. It reached rescue after 67 seconds, opened the journal, restarted at 76 seconds and ran out of warmth 77 seconds later. The second restart restored 5 Food, 6 Warmth and 5 Morale with two endings found. The local capture log with exact inputs and states is at `game/.git/review/full-run/run.txt`.
- The full engine search (`searchGameReadings`, 200,000-state limit) completed for each of the three run lengths in each of the three presets. All six endings were reached in every configuration. `validateGame` reported no findings. The five-day Standard search explored 17,052 distinct engine states, with no stuck screens, unseen screens or never-offered choices.
- An independent traversal compared every preview with the resulting flags across 140,526 choice transitions. All matched. Every decision in Standard and Early thaw has a way through to rescue. In Whiteout you can reach the last signal without enough supplies for any option. The warning on the previous morning tells you how much to keep. Every earlier decision still has a route to rescue.
- Played through rescue with touch at 15 sizes from 320 × 568 to 2560 × 1080. Rechecked the scrolling journal and guide in both phone orientations after giving the close button its own header. Tested Tab entry, keyboard shortcuts, pointer previews, reduced motion and all six endings in Chromium.
- Local review files are in `game/.git/review/final/`. See `run.txt` for the accelerated replay (ready in 1.2 seconds, 60 fps, no errors, rescue, restart, hunger and restart), `endings.png` for all six outcomes and `mobile.png` for a phone walkthrough. These files stay outside the starter payload.
- Compare `theme-before.png` and `theme-after.png` in that folder. I changed `names.hero` from Mara to Sana, `palette.coatTint` from `#00000000` to `#009ca6` and `tuning.food` from 5 to 7, then reloaded. I also played three-day and four-day remixes through rescue with a different cast and custom difficulty menus. The original theme is restored.

## Next

I’d try one alternative lookout encounter keyed to the guide’s job. It could reuse the watchtower and existing gear, with new dialogue and one different payoff on the ice.
