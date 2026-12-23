# Implementation and checks

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

This file gives away the endings.

## The house

The door locks as Mara enters Briar House. She hears her own voice on a ringing phone. A voice can be copied, a knock miscounted and a thread matched. Spend light for information, keep the line live for a last call, or cut it to feed the lamps. Reading is free, even at one light. Reaching zero cuts directly to the blackout ending.

| Screen | Outcome |
| --- | --- |
| s-1 | The foyer offers three leads. Phone, hall table or front door. |
| s-90 | First Light. The sisters escape together. |
| s-91 | One Left. Mara gets out alone. Making rescue compulsory changes this from neutral to bad. |
| s-92 | The Guest. Mara lets the imitation out. |
| s-93 | Lights Out. The house keeps Mara's voice on the line. Her last words become the warning in the foyer. |
| s-94 | A Fair Trade. With one light left, Mara stays so Nell can leave. |

## How it works

- `story.ts` builds the `pof.decision-game/1` graph from `theme.json`. Poof parses and validates it. The story engine owns conditions, light, carried evidence, companions and consequences. The test of identity and the final crossing resolve at two automatic junctions.
- `play.ts` drives a walk through the engine and reads the offered choices, lines and history. No roll, timed click, AI or hidden random choice decides a character's identity. Going back upstairs costs light, so even repeated trips end.
- `main.ts` binds the page to the walk. The journal and five outcomes use stable screen IDs. Only the set of endings is sent to Poof's local host save slot `manual-1`. Reloading starts a new run with the current theme. Sound and colour selections last for the current page. `window.__game.state()` returns a snapshot inside the game frame.
- `stage.ts` pins light, eye glints, sparks and clickable areas to the illustrations. The engine's seeded `valueAt` supplies repeatable title wear and motes. Masks keep text and colours editable. `sound.ts` synthesizes a ring, knocks and short cues locally. Audio starts off. Both the ripples and the per-ear knocks share the signal rule. The menu supports reduced motion and starts with the system preference.

## Engine gaps

The decision-story renderer is intentionally HTML and CSS. The story engine supplies the decisions, routes and text. This starter adds its own presentation for the illustrated journal, lettering, light meter, picture hit areas, scene effects and Web Audio. No engine package changes or third-party imports were needed.

The light player's outer status strip polls the optional Poof Bridge even when the game never calls it. Without a bridge, the browser can log a refused loopback request from the host. For clean captures I used a local, unpaired Poof bridge with no providers, no games allowed and in-memory storage. The game itself has no bridge dependency or network calls.

## Checking the story

Run this development check from `poof/standard` in the supplied workspace with Node 24. The temporary Node resolver points the starter's `@pof-std` imports at the installed Standard packages, as the player does for the browser.

```sh
node --input-type=module -e "import {registerHooks} from 'node:module'; registerHooks({resolve(id,ctx,next){return next(id,id.startsWith('@pof-std/')?{...ctx,parentURL:import.meta.url}:ctx)}}); await import('../../game/story.test.ts')"
```

The default story search completed at 814 positions. It found every screen, every choice and all five endings, with no stuck position. `story.test.ts` also follows the engine's shortest route to each ending through the same functions as the game, then checks a custom five-light run with mandatory rescue, left door, four knocks and an imitation that skips one. A separate walk of the default story checked all 2,085 visible choice transitions with all flags retained, including the light costs shown to the player. The engine's search merges positions whose remaining decisions are identical.

## Player checks

I used the supplied player on port 4606. For reproducible captures, start the player as in [README.md](README.md). To give the outer status strip a local response, the following optional command starts the unpaired bridge from `poof/standard` in a separate terminal. Stop both processes with Ctrl+C after testing.

```sh
node --input-type=module -e "import {startBridgeServer,DeviceStore,memoryBackend,PairingCodes} from '@pof-std/bridge'; const bridge=await startBridgeServer({port:47606,providers:[],devices:new DeviceStore(memoryBackend()),pairing:new PairingCodes(),allowedGames:()=>[]}); console.log(bridge.urls); process.on('SIGINT',()=>bridge.close())"
```

From the starter workspace, the following capture runs the win and loss back to back in one frame.

```sh
node tools/shot.mjs --url http://127.0.0.1:4606/?bridge=http://127.0.0.1:47606 --size 1280x720 --out game/.review/baseline --at 2,13,23,33,43,53,63,73,83,133,143,153,160 --click "1015,403@8" --keys "Digit1@18.00:0.1,Digit1@28.00:0.1,Digit1@38.00:0.1,Digit2@48.00:0.1,Digit2@58.00:0.1,Digit1@68.00:0.1,KeyR@78.00:0.1,Digit1@88.00:0.1,Digit1@98.00:0.1,Digit1@108.00:0.1,Digit1@118.00:0.1,Digit1@128.00:0.1,Digit1@138.00:0.1,Digit1@148.00:0.1,Digit2@158.00:0.1"
```

- Click the phone at eight seconds, then press 1, 1, 1, 2, 2, 1 every ten seconds. Listen, climb, untie, choose right, match and pull. The sisters escape in 68 seconds. The shot at 73 seconds shows **First Light**.
- Press R at 78 seconds. Use 1 seven times at the same pace. This time Mara trusts the voice behind the left door. **The Guest** is out by 148 seconds. Press 2 at 158 seconds to see both endings recorded. The player reported ready after 1.2 s, 60 fps, p95 frame time 16.8 ms and no console or page errors.

### Theme proof

I temporarily edited exactly these values, then reloaded the player.

| Setting | Shipped | Trial |
| --- | --- | --- |
| `names.hero` | Mara | Rowan |
| `palette.accent` | #e44035 | #47cdeb |
| `tuning.light` | 7 | 5 |

```sh
node tools/shot.mjs --url http://127.0.0.1:4606/?bridge=http://127.0.0.1:47606 --size 1280x720 --out game/.review/reshape --at 2,23,43,53 --click "1015,403@8" --keys "Digit1@18.00:0.1,Digit1@28.00:0.1,Digit1@38.00:0.1,Digit2@48.00:0.1"
```

Compare `t002.png` in the two capture directories for the name, phone, ink and gauge. At `t043.png` the same four decisions leave three lights in the original and only one in the trial. At `t053.png` the original reaches Nell and the trial reaches **Lights Out**. The five-light graph still has all five endings. I restored the shipped values after the test. Captures are local review material, excluded from the starter commit.

### Final capture and replays

The final desktop run reported ready in 1.2 seconds, 60 fps, a 16.7 ms p95 frame time and no console or page errors. The quick sequence wins, restarts, loses and opens the journal. See `game/.review/final/overview.webp` locally.

```sh
node tools/shot.mjs --url http://127.0.0.1:4606/?bridge=http://127.0.0.1:47606 --size 1280x720 --out game/.review/final --at 0.7,4.95,6.8,8,11.9,14.9,16,17.2 --keys "Digit1@1.25:0.1,Digit1@2.25:0.1,Digit1@3.25:0.1,Digit1@4.25:0.1,Digit2@5.25:0.1,Digit2@6.25:0.1,Digit1@7.25:0.1,KeyR@8.25:0.1,Digit1@9.25:0.1,Digit1@10.25:0.1,Digit1@11.25:0.1,Digit1@12.25:0.1,Digit1@13.25:0.1,Digit1@14.25:0.1,Digit1@15.25:0.1,Digit2@16.25:0.1"
```

In another single session I pressed R between the following routes, then 2 for the complete journal. All five endings also persisted after a reload in touch tests. A 90-second reading break cost no light.

| Number keys | Result |
| --- | --- |
| 11113221 | First Light via the phone |
| 311231 | One Left |
| 21211111 | The Guest via the spare fuse |
| 11111331 | Lights Out |
| 1112221 | A Fair Trade |

At 390×844, M and then 11111211 with ten seconds between decisions revealed the imitation and led to A Fair Trade in 79 seconds. Each knock leaves a bright scratch on the corresponding door, even with sound off. Narrow layouts and touch were tested in Chromium emulation. A separate copy with a long title, ten lights, a different cast, compulsory rescue and the reverse knock rule also passed the contract and story checks.

## Further work

I'd record another round of first-time players to see who recognizes the wrist thread and how many try calling back from the lock. The next illustration I would add is a view from inside the door on a return to the landing. That would need room in the art budget, so a first step would be to try a smaller WebP of the existing cellar.
