# Implementation and checks

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

This file gives away the solutions.

## Design

The Velvet Line is one Detective starter, with a choice of three tellings of the same crime. The opening is the suspect lineup. A first interview costs one question and produces an alibi plus a record about someone else. The inspector brings up a record already in hand when asking its subject about luggage. The suspect’s reaction changes with the truth. A second question costs one follow-up. At the default budget two follow-ups always suffice, since each suspect searched a different bag.

Only the thief lies. One deduction identifies the liar and a second finds the jewel. Naming the thief and finding the stone yields **Case closed**. Naming the right suspect alone yields **The missing jewel**. Finding the stone alone yields **A clean getaway**. Missing both yields **Wrong arrest**. Each ending explains the conflicting evidence and reveals the actual hiding place.

| Twist | Culprit | Contradiction | Bag |
| --- | --- | --- | --- |
| Moonrise | Felix Noir | No moonlight inside Blackpine Tunnel | Hatbox |
| Encore | Ruby Vale | The recording booth closed early | Violin case |
| Nightfall | Otto Briggs | Coach Nine never left the depot | Mailbag |

## How it works

- `case.ts` builds and parses the decision game with `@pof-std/story-engine`. The engine owns the screens, flags, lines, available choices and verdict routes. The interface reads the current walk. The clock reserves one question per unheard alibi, so even spending every spare question leaves a way forward.
- `main.ts` connects to `@pof-std/engine-host` with the ID from the local manifest, handles controls and exposes `window.__game`. The player runs this in an opaque sandbox. Focus can enter with Tab, a click or a tap. It saves the ids of the solved cases in `auto-1`, never a run.
- `view.ts` renders semantic buttons and a native casebook dialog. Common styles live in `style.css`, viewport adjustments in `layout.css`. `motion.css` and `effects.ts` handle rain, lamp light, evidence, the final search and the verdict stamp. Motion is optional and cannot change a choice.
- The built-in image generator produced the portraits, frames, train scenes and prop sheet. Sharp cropped and compressed the artwork to 18 text-free WebPs totalling 1,390,466 bytes. The watch, notebook, exhibits and other objects are separate from their labels.

## Player and engine notes

The story engine supplies all the branching logic needed here. There is no built-in physical casebook, suspect lineup or luggage reveal. These presentation features use the page APIs provided for decision stories. The game has no AI calls, remote fonts, analytics or remote assets.

The light player separately polls a local Poof Bridge. With no helper on its default port, Chromium logged a connection refusal from that poll. For isolated captures I started Poof’s own bridge on loopback with an in-memory device store, no providers, no pairing and no allowed games. I passed the bridge URL in the player’s `?bridge=` parameter. This leaves the game unchanged. The capture tool and Poof files were not edited.

## Verification

Run the following from the workspace parent of `game/`. Use the local URL printed by the player. The test bridge is optional for playing.

```powershell
node poof/standard/packages/engine-play/src/cli.ts game --port 4605
node tools/check.mjs game --genre detective
```

For the captures I used `node tools/shot.mjs --url <player-url> --out game/.qa/<run> --at <seconds> --keys "<inputs>"`. The shot tool clicks the centre of the frame for focus. That selects the centre portrait without asking a question.

| Path | Inputs, in order | Last screen |
| --- | --- | --- |
| Win | 3, Enter, Esc, 2, Enter, L, Esc, 1, Enter, L, Esc, N, Esc, A, 2, Enter, 1, Enter | `s-90` |
| Loss | 3, click Question Otto, L, Esc, 1, Enter, L, Esc, 2, Enter, Esc, N, Esc, A, 1, Enter, 3, Enter | `s-93` |
| Catch only | Follow the win path but choose bag 2 | `s-91` |
| Recovery only | Follow the win path but accuse suspect 1 | `s-92` |

For the timed 1280 × 720 win, capture `2,26,37,69,85,90.7,94` with these keys.

```text
Digit3@4:0.1,Enter@6:0.1,Escape@16:0.1,Digit2@18:0.1,Enter@20:0.1,KeyL@31:0.1,Escape@41:0.1,Digit1@43:0.1,Enter@45:0.1,KeyL@54:0.1,Escape@61:0.1,KeyN@63:0.1,Escape@75:0.1,KeyA@77:0.1,Digit2@80:0.1,Enter@83:0.1,Digit1@87:0.1,Enter@90:0.1
```

For the loss, capture `2,10,60,78,87` with `--click "643,634@6"` and these keys.

```text
Digit3@4:0.1,KeyL@14:0.1,Escape@21:0.1,Digit1@23:0.1,Enter@25:0.1,KeyL@32:0.1,Escape@39:0.1,Digit2@41:0.1,Enter@43:0.1,Escape@52:0.1,KeyN@54:0.1,Escape@66:0.1,KeyA@68:0.1,Digit1@71:0.1,Enter@75:0.1,Digit3@80:0.1,Enter@83:0.1
```

### Theme proof

Capture `--at 2,6 --keys "Enter@3:0.1"` twice, reloading after changing exactly these values.

| Key | Shipped | Test |
| --- | --- | --- |
| `palette.accent` | `#f7ca78` | `#8af1cd` |
| `names.cat` | Felix Noir | Jasper Moss |
| `tuning.questions` | 5 | 6 |

The title, controls and labels turned mint. The middle card, action and interview showed Jasper Moss. The clock changed from 1 AM with five questions to midnight with six. After the first interview the counts were four and five respectively. The original theme was restored.

### State search

The engine’s `parseGame`, `validateGame` and `exploreGame` completed for all three variants at each supported question budget. Per variant, four questions reached 166 states, five reached 274 and six reached 309. Every search completed with no findings, stranded states, inaccessible screens or unused choices. I also played the six interview orders with every affordable subset of follow-ups and all nine suspect/bag pairs for each version, including free revisits and changing the accusation. All 3,078 runs matched the expected ending.

### Browser checks

The reference win (94 seconds) and loss (87 seconds) became playable in 1.2 and 1.1 seconds respectively. Each run reported 60 fps on the shared machine, zero page or console errors and zero host issues. The viewport pass exercised the board, interviews, follow-ups, accusation, luggage and ending at 22 sizes from 320 × 568 through 3440 × 1440. A touch run on a 390 × 844 phone opened the casebook, changed a suspect, recovered the sapphire and started the next twist.

After the third interview, **N** then **C** draws a red thread from each alibi to its matching record. This uses the same `checks` fields as the confrontations and costs no time. I tested the comparison toggle at seven viewport sizes and checked all 18 possible culprit and luggage assignments in memory. All 54 comparisons of evidence, reactions and hiding places passed. I also changed the names of the cast, detective, jewel and bags in memory and checked all three stories for leftover names.

The final local capture in `game/.qa/final/` used `--at 1,20,39,44,56,58.7,61,62.8,81`. It showed the comparison at 44 seconds, **Case closed** at 61, a fresh five questions after **R** and **Wrong arrest** at 81. The second pass used accelerated input. The player was ready in 1.2 seconds and ran at 60 fps with zero reported errors. The local theme proofs are `game/.qa/before.webp` and `game/.qa/after.webp`. These captures are outside the starter’s tracked files.

```text
Digit3@2:0.1,Enter@3:0.1,Escape@9:0.1,Digit2@10:0.1,Enter@11:0.1,KeyL@17:0.1,Escape@23:0.1,Digit1@24:0.1,Enter@25:0.1,KeyL@31:0.1,Escape@36:0.1,KeyN@37:0.1,KeyC@40:0.1,Escape@47:0.1,KeyA@48:0.1,Digit2@50:0.1,Enter@52:0.1,Digit1@55:0.1,Enter@58:0.1,KeyR@62:0.1,Digit3@63:0.1,Enter@64:0.1,KeyL@65:0.1,Escape@66:0.1,Digit1@67:0.1,Enter@68:0.1,KeyL@69:0.1,Escape@70:0.1,Digit2@71:0.1,Enter@72:0.1,Escape@73:0.1,KeyA@74:0.1,Digit1@75:0.1,Enter@76:0.1,Digit3@77:0.1,Enter@78:0.1
```

## Next idea

Give each passenger a different reason to risk the theft in a second setting, with three new interlocking records. Keep one train, three portraits and two deductions per run.
