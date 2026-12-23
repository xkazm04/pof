# Starfall Express development notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## What’s here

A silent visual novel for Poof’s decision-story framework. Six replies and two turns of a ticket lead to three illustrated endings. The opening changes a question at the bell. The passenger’s plans change both Mira’s recollection and what happens after the ride. The shared ride requires trust and a deliberate invitation. Trading places and boarding alone remain available.

The reply stubs scatter sparks, Mira changes expression, the sky darkens and the ticket turns in the light. The journal stores discovered illustration IDs in the host’s auto-1 slot. Reloading starts the conversation with fresh flags. [ART.md](ART.md) documents the built-in generation prompts and Sharp conversions for all ten WebPs in art/ totaling 1,439,068 bytes.

## Engine fit

No blocking engine gaps. The Standard supplies the schema, conditional lines, flag bounds, branches, walk, choice log and host store. The page uses native buttons, dialogs, TypeScript and CSS. main.ts uses historyOf to resolve conditional speech and presents all three lines of the letter screen together before advancing. journal.ts takes the game ID from the local manifest.

The dev player independently polls an optional bridge on port 47321. When absent, Chromium reports a refused connection from the host page. For offline screenshots I pointed the player’s bridge option at a local unpaired status response with no providers. The game has no AI calls. Neither player nor screenshot tool was edited.

## Reproduce the checks

Start the player as in [README.md](README.md). From the workspace in PowerShell, run

```powershell
New-Item -ItemType Directory -Force game/.qa
Set-Content -Encoding ascii game/.qa/bridge.json '{"pof":"pof.bridge/1","version":"0.1.0","paired":false,"providers":[]}'
$player = "http://127.0.0.1:4600/?bridge=/game/.qa/bridge.json%3F"
node tools/shot.mjs --url $player --at 1,4,8,11,15,20,24 --out game/.qa/final --keys "Digit2@1.6:0.1,Digit1@3:0.1,Digit1@5:0.1,Space@7:0.1,Enter@10:0.1,Digit1@12:0.1,Digit1@13.5:0.1,Digit1@16:0.1,Enter@22:0.1"
node tools/shot.mjs --url $player --size 390x844 --at 2,40,70,80,87 --out game/.qa/trade --keys "Digit3@9:0.1,Digit2@19:0.1,Digit1@29:0.1,Space@36:0.1,Enter@44:0.1,Digit2@54:0.1,Digit1@64:0.1,Digit2@74:0.1,Enter@84:0.1"
node tools/shot.mjs --url $player --at 2,40,70,80,87 --out game/.qa/bad --keys "Digit1@9:0.1,Digit3@19:0.1,Digit3@29:0.1,Space@36:0.1,Enter@44:0.1,Digit3@54:0.1,Digit3@64:0.1,Digit3@74:0.1,Enter@84:0.1"
node tools/check.mjs game --genre visual-novel
```

| Ending | Inputs in order | Outcome |
| --- | --- | --- |
| Two for Tomorrow | 2, 1, 1, Space, Enter, 1, 1, 1 | Share the fare and send back the note |
| The New Conductor | 3, 2, 1, Space, Enter, 2, 1, 2 | Trade places and meet again later |
| Six Minutes to Midnight | 1, 3, 3, Space, Enter, 3, 3, 3 | Board alone and reset the clock |

The final command sequence for the shared ride is accelerated. A paced run used a click at (883, 310) to select reply 2, then the remaining inputs above to reach the ending at 75 seconds. The phone trade and desktop loop reached their endings at 74 seconds. Enter replays. The fresh capture was ready in 1.3 seconds.

## Theme proof

I ran the following sequence before and after editing three values in theme.json, reloading the player and changing the output folder to game/.qa/after.

```powershell
node tools/shot.mjs --url $player --at 2,65,75 --out game/.qa/before --keys "Digit2@8:0.1,Digit1@18:0.1,Digit1@27:0.1,Space@34:0.1,Enter@41:0.1,Digit1@49:0.1,Digit2@59:0.1,Digit1@69:0.1"
```

Both runs earned four stars. The t002.png and t065.png pairs show names.conductor changing from Mira to Iris, palette.accent from #aa384f to #00685d, and tuning.trustNeeded from 4 to 5. The final input worked only with the four-star target. Defaults were restored. The local .qa folder is ignored by git so the capture files stay out of marketplace copies.

## Results

- The engine parsed the document. validateGame found no defects. exploreGame completed 35 distinct search positions with no stuck screens, unreachable scenes or never-offered replies.
- [verify.ts](verify.ts) visited all 11 screens, 20 authored choices and 518 paths. Each route shows 247–280 words including available replies. All 40 combinations of supported targets, starting trust and the sharedFare switch retained all three outcomes.
- The Chromium sweep exercised all 518 routes using number keys, arrows, mouse and touch. All outcomes matched the engine with 32 shared rides, 243 trades and 243 time loops. The later move of the passenger’s backstory into theme.json produced a byte-identical story document.
- A separate layout pass covered 19 sizes from 320 × 568 to 2560 × 1080. Tests exercised settings, rewind, the gallery and all three unlocks surviving a reload. Firefox also played all three outcomes. TypeScript passed the Standard’s strict checks.

## Next

I’d give Mira a new opening line on replays after the time-loop ending. The journal already remembers which illustrations the player has seen.
