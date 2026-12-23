# Implementation and checks

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## What runs

Call Me Sunday is a single-player `dating-sim` starter using the `decision-story` framework. Six days of conversations feed a Sunday call. The default game has 31 screens, eight decisions per run and five endings. A typical run has about 300 words including the selected replies.

- [story.ts](story.ts) builds and parses a `pof.decision-game/1` document. Two bounded trust flags drive the visible meters. Three enum flags remember the walk home, the storm and the fireworks. Choices, additions, conditions, replies and ending routes all live in that document.
- [main.ts](main.ts) uses the public story-engine walk functions. A short page shows the current step's lines together. Calls use `follow` after the answer delay or a press. The engine selects the route. No dice, model or external requests are involved.
- [stage.ts](stage.ts) reads the stage directions and the change in hearts. The portraits, phone, floating gains, rain, sky and printed photos are DOM and CSS. The game is intentionally silent.
- [diary.ts](diary.ts) reads the actual walk. [album.ts](album.ts) uses the manifest's current ID and Poof host slot `manual-1` for the unlocked ending IDs. It works in memory when the host store is unavailable. A reload starts over, so an edited story never inherits a stale walk.

## Engine gaps and next work

The standard story engine has the rules needed here. A page renderer is part of this framework's contract. The custom portrait staging, day tracker, keepsake viewer and reduced-motion styles live in the starter. No changes were made to Poof source.

The light player polls its optional AI bridge even with no AI capability declared. A plain launch without that helper plays normally. The parent page can log a refused connection on port 47321, which the screenshot tool counts when Chromium omits the URL from its error text. For an offline test, the player's documented `bridge` URL override below supplies a local data URL with an unpaired, empty provider list. This affects the host status poll only. The game code, browser error reporting and supplied tools are unchanged.

If extending this story, I would add a short Monday-after epilogue for each friendship, using the spare film and the band rehearsal as starting points. For the player, an explicit switch to disable bridge polling on offline games would simplify testing.

## Reproduce the checks

Run these commands from the workspace with Node 24 and the supplied Standard dependencies. The resolver is only needed to run the test directly under Node. The light player sets up its own package mapping.

```powershell
node tools/check.mjs game --genre dating-sim
node -e "const m=require('node:module'), r=m.createRequire(require.resolve('./poof/standard/package.json')); m.registerHooks({resolve(s,c,n){ return n(s.startsWith('@pof-std/')?require('node:url').pathToFileURL(r.resolve(s)).href:s,c)}}); require('./game/verify.ts')"
node poof/standard/packages/engine-play/src/cli.ts game --port 4604
```

[verify.ts](verify.ts) runs structural validation, a full engine search with a 50,000-state ceiling, and a separate walk through every input sequence. It fails on an incomplete search. It also checks a no-bonus week and a six-heart week. With the shipped settings the search completed in 241 states. No stuck, unreachable or never-offered paths, duplicate outcomes for sibling choices, or redundant writes were reported.

| Ending | Screen | Complete sequences | Choices in order |
| --- | --- | ---: | --- |
| Side B | s-72 | 36 | 1 1 1 2 1 2 2 1 |
| A little out of focus | s-75 | 36 | 2 1 2 2 2 1 2 2 |
| Just bandmates | s-73 | 92 | 2 2 1 2 2 2 2 1 |
| A roll of film | s-76 | 92 | 1 1 1 1 1 1 1 2 |
| The midnight club | s-77 | 12 | 1 1 2 1 2 1 2 3 |

Press Space after each day's reply. Friday has two decisions before the reply. The counts distinguish all 128 possible weeks and each available final call. Of those weeks, 70 permit at least one date, two allow either date and 12 unlock the group choice.

### Screenshots and theme proof

While the server runs, open a second PowerShell in the same folder. This 1280×720 run takes the first choice by mouse, then plays at reading pace. It opens the diary after the answer and restarts.

```powershell
$url = 'http://127.0.0.1:4604/?bridge=data%3Aapplication%2Fjson%2C%7B%22pof%22%3A%22pof.bridge%2F1%22%2C%22version%22%3A%220.0.0%22%2C%22providers%22%3A%5B%5D%2C%22paired%22%3Afalse%7D%23'
$keys = 'Space@11:0.1,Digit1@17:0.1,Space@22:0.1,Digit1@28:0.1,Space@34:0.1,Digit2@40:0.1,Space@46:0.1,Digit1@52:0.1,Digit2@58:0.1,Space@64:0.1,Digit2@71:0.1,Space@77:0.1,Digit1@83:0.1,KeyD@92:0.1,Escape@95:0.1,KeyR@97:0.1'
node tools/shot.mjs --url $url --at 1,5.5,15,20,38,53.5,61,73,80,85,90,94,99 --out game/.proof/before --click "380,610@5" --keys $keys
```

Then edit only these three values in `theme.json` and repeat the same command with `--out game/.proof/after`. Restore the defaults afterward.

| Key | Shipped | Temporary |
| --- | --- | --- |
| `palette.music` | `#ff94b1` | `#bc9aff` |
| `names.music` | Mina | Iris |
| `tuning.hearts` | 5 | 6 |

The local captures are under `.proof/before/` and `.proof/after/`. They are ignored by Git to keep PNGs out of the starter. Compare `t001.png` for the color, labels and goal, `t080.png` for the same five hearts on Sunday and `t090.png` for the result. The first run reached Side B, the second Just bandmates. Both returned to Monday at 99 seconds. Readiness was 1.1 and 1.2 seconds respectively. The tool reported 60 fps, 16.7 ms p95 and no errors in either capture.

### Final playthrough

Use the same `$url` above with the shipped theme.

```powershell
$keys = 'Space@7:0.1,Digit1@11:0.1,Space@15:0.1,Digit1@19:0.1,Space@23:0.1,Digit2@27:0.1,Space@31:0.1,Digit1@35:0.1,Digit2@39:0.1,Space@43:0.1,Digit2@47:0.1,Space@51:0.1,Digit1@57:0.1,KeyD@64:0.1,Escape@67:0.1,KeyR@69:0.1'
node tools/shot.mjs --url $url --at 1,4,10,17,25,32,37,40,45,54,59,62,65,71 --out game/.proof/final --click "380,610@3" --keys $keys
```

The final capture was ready in 1.2 seconds. It shows the ferry bell gift at 40 seconds, three Sunday choices at 54, Side B at 62, the album at 65 and Monday again at 71. The tool exited successfully with no page errors, 60 fps and 16.8 ms p95. The light player's Vite log separately reported a pre-transform miss for `/game/main.ts` on load. The browser loaded the module and played through normally.

The engine test covers all 268 complete sequences. A separate Chromium sweep confirmed 192 sequences before the final layout adjustments, including all 31 screens and five endings. It checked the score after each action, varied the window size and reduced motion setting, and rotated between number keys, arrow keys, mouse and touch. The final build also passed checks with eight-letter names, a six-heart goal, a three-choice Sunday on a portrait tablet, and the diary in a 640×360 window. A delay of 80 ms answered automatically. Zero waited for Space.
