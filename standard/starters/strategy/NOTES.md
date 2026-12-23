# Build notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

Bramblekeep is a single-player decision story for the `strategy` starter. It opens at the first ruling. Each of four visitors comes twice. Your first audience with each visitor changes the second one. A cracked bell, an early frost and the last boat out of Lowbank connect the home front to the rescue.

## Implementation

- [petitions.ts](petitions.ts) contains the weekly petitions, conditional lines, button text and chronicle entries. [kingdom.ts](kingdom.ts) builds and parses a `pof.decision-game/1` document with 8 petitions, 32 short consequence screens and 6 endings.
- Each press takes one `chooseOnWalk` step and one automatic `follow` route. The chronicle retains the consequence screen’s `happens` text. The engine selects the lines, offers, bounded resource writes and ending. A forecast is a trial walk, which the page commits on selection. There’s no second set of rules in the UI.
- [main.ts](main.ts) renders the court, controls and book, honors the copied manifest’s ID when connecting to the host, and exposes `window.__game`. [motion.ts](motion.ts) handles leaves, snow, wax seals, meter reactions and lanterns. Randomness only varies decoration. No network service, audio or storage is needed. The best lantern count stays in this tab until reload.
- [ART.md](ART.md) has the built-in generation prompts and final asset paths. The 16 WebPs total 1,448,066 bytes. The local screenshots live outside the copied files under `.git/proof/` in this build workspace.

## Engine fit

No engine changes were needed. The story engine gives the full walk but no combined weekly cost preview. The local `inspect()` adapter reads the result of a trial choice plus route. DOM buttons, CSS and the Web Animations API provide keyboard focus, touch targets, responsive layouts and motion as intended for a decision story.

## Recheck after editing

From the starter workspace, run `node tools/check.mjs game --genre strategy`. To exercise [verify.ts](verify.ts) using Node 24 and this light copy’s package resolution, run the following command from the same directory.

```powershell
node --input-type=module -e "import {registerHooks} from 'node:module'; registerHooks({resolve(id,c,next){return next(id,id.startsWith('@pof-std/')?{...c,parentURL:new URL('./poof/standard/package.json',import.meta.url).href}:c)}}); const {verify}=await import('./game/verify.ts'); console.log(verify())"
```

This checks validation, three available decrees at every visit, reachable consequences and endings, resource bounds, costs against the theme, warning and forecast accuracy, and the optional three-lantern goal. It enumerates choice sequences, including short losses. The random win rate weights each choice equally at its fork.

| Mode | Complete paths | Wins | Three lanterns | Random win rate |
| --- | ---: | ---: | ---: | ---: |
| Harvest | 2,981 | 2,119 | 299 | 32.30% |
| Lean year | 975 | 557 | 24 | 8.49% |

The engine’s separate `exploreGame` search with a 100,000-state limit completed at 2,923 states for Harvest and 1,227 for Lean year. Both runs reached all six endings and every option. No stuck or unreached screens appeared. `validateGame` returned no findings.

## Light-player checks

From the starter workspace, start `node poof/standard/packages/engine-play/src/cli.ts game --port 4603`. The unmodified development **host** polls its optional Bridge endpoint even for an offline game. Without a bridge, Chromium can report `ERR_CONNECTION_REFUSED` for that poll. These captures used a local Poof Bridge with in-memory storage, no providers, no pairing and no allowed games. Only the player uses this endpoint. For an isolated capture, start a separate local instance in a second terminal and substitute its printed loopback address in the commands below.

```powershell
node --input-type=module -e "import {startBridgeServer,DeviceStore,memoryBackend,PairingCodes} from './poof/standard/packages/bridge/src/index.ts'; const local=await startBridgeServer({port:0, hosts:['127.0.0.1'], providers:[], devices:new DeviceStore(memoryBackend()), pairing:new PairingCodes({}), allowedGames:()=>[], pairsPerMinute:0}); console.log('QA only',local.urls); process.on('SIGINT',()=>local.close().then(()=>process.exit(0)))"
```

The example URL below uses the temporary port assigned on this machine. Elapsed times in the input scripts are seconds after readiness.

```powershell
node tools/shot.mjs --url "http://127.0.0.1:4603/?bridge=http://127.0.0.1:60956" --size 1280x720 --out game/.git/proof/win --at 2,40,47,76,80,89 --keys "Digit1@9.00:0.09,Digit1@18.00:0.09,Digit2@27.00:0.09,Digit1@36.00:0.09,Digit3@45.00:0.09,Digit3@54.00:0.09,Digit2@63.00:0.09,Digit3@72.00:0.09,KeyC@79:0.1,Escape@82:0.1,KeyR@87:0.1"
node tools/shot.mjs --url "http://127.0.0.1:4603/?bridge=http://127.0.0.1:60956" --size 1280x720 --out game/.git/proof/loss --at 2,46,70,73,78,82 --keys "Digit1@18.00:0.09,Digit1@27.00:0.09,Digit2@36.00:0.09,Digit1@45.00:0.09,Digit3@54.00:0.09,Digit1@63.00:0.09,Digit2@72.00:0.09,KeyC@77:0.14,Escape@80:0.12" --click "887,438@9"
```

- **Win** — `1 1 2 1 3 3 2 3` brings home The Free Fleet with 7 Gold, 7 Grain, 7 Trust and all three lanterns. C reviews the season. Escape closes the book and R restarts.
- **Loss** — click Hire more reapers, then press `1 1 2 1 3 1 2`. The sleds use the last Grain in week eight. The Empty Valley ends with 8 Gold, 0 Grain and 9 Trust.
- **Theme proof** — compare `.git/proof/before/t002.png` and `.git/proof/after/t002.png`. On reload, `palette.accent` changed from `#aa3044` to `#14645b`, `names.hero` from Queen Rowan to Warden Moss, and `tuning.gold` from 7 to 9. Both the UI and frame state changed. The defaults are restored.

## Browser coverage

The two 72-second captures above both reported ready in 1.1 seconds, 60 fps and no errors. In a separate set of 14 Chromium runs, each mode covered all 32 decrees, all six endings and wins with zero through three lanterns. The seven Harvest runs took 95–96 seconds each, including opening settings. The Lean year checks used accelerated input. Inputs included arrow keys and Enter, number keys, mouse clicks and touch. Five consecutive seasons in one tab also exercised held keys, rapid presses, rotation, motion preferences, the chronicle and replay.

A separate copy with a new manifest ID and title won with three lanterns. Its opening court passed 31 viewport checks from 320×568 to 2560×1080. Changing the first visitor to the owl, raising capacity to 12, setting a reserve of 2 and moving frost to week four all worked on reload. See `.git/proof/copy/reshaped.png` and `.git/proof/copy/early.png` in the build workspace.

The final capture in `.git/proof/final/` reported ready in 1.2 seconds, 60 fps and no errors. It uses the win sequence above at 7.5 seconds per ruling. C opens the chronicle, Escape closes it and R starts over. Four presses of 1 then spend the last Gold and reach A Crown for Sale. The exact command and frame states are in `run.log`.

## Next

I’d playtest the frost warning with new players. If they miss it, I’d try a weather forecast beside the date and compare how often the first frost catches people with one Grain left.
