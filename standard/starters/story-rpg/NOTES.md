# Build notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## The game

The Ember Trail is the `story-rpg` starter for `decision-story`. One evening, a keeper must guide a ferry through river fog. A spark buys a guide at the pass or thaws a guard at the bridge. Bring both friends to the top, barter for their gear or leave a signal along the way.

There are six decisions. The first is live as soon as the opening scene appears. At the tower the cost and consequences of lighting the beacon depend on the party, the prism and the fuel left. In particular, posting the owl at the gate saves fuel and costs a place in the final circle. A keeper without enough sparks can make a permanent sacrifice.

`story.ts` builds one engine document with bounded sparks and five finite status flags. The game uses `parseGame`, `startWalk`, `offered`, `chooseOnWalk`, `follow` and `historyOf` from `@pof-std/story-engine`. The two shore outcomes share one descent. An engine route reads the signals left on the way up. The same walk drives the party display, the story, projected spark changes and the journal. Portraits show any items that companions lend you. Listen for the exchange at the lake if you bring both friends. A polished shield can do more than stop wind.

The host keeps a collection of discovered endings in `auto-1` under the copied game's manifest ID. An edited theme or story keeps every ending that still exists. The game opens at the pass on every reload and also works without storage.

## Player checks

From the showcase starter workspace, run the player in one terminal and the checks in another.

```powershell
node poof/standard/packages/engine-play/src/cli.ts game --port 4602
node tools/check.mjs game --genre story-rpg
```

Open [the player](http://127.0.0.1:4602/) and focus the game. In each row below, press one digit per page. Press R at the ending to start again.

| Ending | Keys | What to look for |
| --- | --- | --- |
| Three Keepers | 1 1 1 1 2 1 | Both friends reach the tower. The fire burns turquoise. |
| The Scarlet Hare | 1 1 1 1 1 1 | The knight holds the gate. The spell changes the keeper. |
| The Glass Sun | 1 2 2 1 1 1 | Carry the intact prism up the hidden stairs. |
| The Long Way Home | 1 1 1 2 1 3 | The camp signal brings the ferry in. |
| Lost in the Fog | 1 1 2 1 3 3 | One spark survives the gale. Leave the tower dark. |
| The Endless Watch | 1 1 1 2 2 2 | Run out of sparks. Become the light. |

The light player polls its optional AI bridge even for games that use no AI. The default local bridge was offline during capture. To isolate game errors I supplied the host’s `bridge` query option with an inline, unpaired status and no providers. The player strip reads “unpaired”. This only affects the host’s status poll. No player or capture tools were modified.

```powershell
$url = 'http://127.0.0.1:4602/?bridge=data:application/json,%7B%22pof%22%3A%22pof.bridge%2F1%22%2C%22version%22%3A%220.0.0%22%2C%22providers%22%3A%5B%5D%2C%22paired%22%3Afalse%7D%23'
node tools/shot.mjs --url $url --at 2,14,25,36,51,63,78 --out game/proof/loss --click "251,622@11" --keys "Digit1@23:0.1,Digit2@34:0.1,Digit1@48:0.1,Digit3@60:0.1,Digit3@74:0.1"
node tools/shot.mjs --url $url --at 2,14,27,39,52,65,78.6,79.2,81 --out game/proof/win --keys "Digit1@12:0.1,Digit1@25:0.1,Digit1@37:0.1,Digit1@50:0.1,Digit2@63:0.1,Digit1@78:0.1"
```

These timings allow reading each passage. The game imposes no wait or timer. The win took 78 seconds and the loss took 74. The capture tool found the game ready in about a second on both runs and reported 60 fps with no page errors. I repeated both routes and a quick replay to the hare ending in one session with this command.

```powershell
node tools/shot.mjs --url $url --at 2,14,27,39,52,65,78.6,79.2,81,86,97,109,120,134,147,161,175.8,177.5,182 --out game/proof/final --click "251,622@95" --keys "Digit1@12:0.1,Digit1@25:0.1,Digit1@37:0.1,Digit1@50:0.1,Digit2@63:0.1,Digit1@78:0.1,KeyR@84:0.1,Digit1@107:0.1,Digit2@118:0.1,Digit1@132:0.1,Digit3@144:0.1,Digit3@158:0.1,KeyR@163:0.1,Digit1@165:0.1,Digit1@167:0.1,Digit1@169:0.1,Digit1@171:0.1,Digit1@173:0.1,Digit1@175:0.1,Digit2@181:0.1"
```

The combined run was ready in 1.1 seconds and measured 60 fps. The frame at 78.6 seconds catches the fox, owl and keeper sending light to the brazier. The next frame shows the fire catching. At 161 seconds the ferry is lost. At 177.5 seconds the keeper has become a hare. The journal shows three discoveries.

For a quick repeat of the opening, six choices, victory and replay, run the command below. The local review folder also contains named images for the before and after comparison, loss, transformation, journal and phone view.

```powershell
node tools/shot.mjs --url $url --out game/proof/ready --at 2,5,8,11,14,17,20,24 --keys "Digit1@3:0.1,Digit1@6:0.1,Digit1@9:0.1,Digit1@12:0.1,Digit2@15:0.1,Digit1@17.5:0.1,KeyR@21:0.1"
```

## Theme reload check

Capture the opener, change just these three values in `theme.json` and load the same player again. Use the same command for the second capture with `after` as the output directory.

```powershell
node tools/shot.mjs --url $url --at 2 --out game/proof/before
```

| Key | Before | After |
| --- | --- | --- |
| `names.hero` | `Rowan` | `Mira` |
| `palette.background` | `#111022` | `#123b36` |
| `tuning.startingSparks` | `3` | `5` |

The opening shot of the win shows Rowan with three flames above a navy story panel. The second capture shows Mira with five flames above a teal panel. “Travel alone” changes from a one-spark gain to “Lantern full.” The debug state also reports Mira and five sparks. All three values are back at their defaults.

I also copied just the tracked files, rewrote the copy’s manifest ID and title and tested a blue-cloaked hare named Mira. With the Glacier palette, gentle difficulty and the curse disabled, the copy reached its renamed solo ending and kept it after reload. I then changed the three values above during play and verified the name, fuel and background before, after and again after restoring the defaults.

## Story verification

In the player’s game frame console, run the following authoring check. It includes a count of the approaches that leave the keeper enough fuel to light the tower and shows any paths with a forced choice.

```js
(await import('/game/verify.ts')).verify()
```

This enumerates complete walks and checks for missing lines, unreachable choices and screens, unplayable states, broken locks, incorrect costs and choices that lack a keyboard shortcut. It returns example keys for every ending. The default game has 117 complete walks. All six endings are reachable. Each nonterminal page shown to the player has at least two available actions. The default passages and choices total about 260–285 words per journey. The Standard’s `exploreGame` search with a 50,000-state limit completed after 136 distinct positions. The graph and reading checks found no errors, repeated writes or equivalent choices.

## Browser checks

A local Chromium test compared the live page and flags against the story engine after each decision. I replayed all 117 routes with mouse clicks, 117 with emulated touch and 117 with the keyboard. For the combined pass I used reduced motion. The keyboard runs alternated between number keys and arrows with Enter or Space. I checked the layout from 320 × 568 portrait and 568 × 320 landscape to 1920 × 1080 desktop. The journal retained all six endings on reload.

I saw the dev player occasionally cancel and retry one of its own local module requests at startup. The retry and the game frame request both returned HTTP 200. No game errors appeared. A separate set of eight loads completed with no cancellations. The first choice worked on each load.

## Engine and art

The dev player maps the game folder when it handles requests. Vite’s initial HTML warmup can try to resolve `/game/main.ts` before that mapping. The `vite-ignore` attribute in `index.html` skips that early lookup. Poof still serves and transforms the module on request, and edits to the theme still reload the page.

The story engine supplies all the branching and state needed here. There was no missing story primitive. The root package surface exposed by the light player does not include `shown` or `spoken`. The page uses the public `offered` and `historyOf` functions for availability and conditional narration. Native buttons, a dialog and CSS handle the layout and keyboard focus. A local canvas adds weather and particle bursts. Reduced motion is available in settings and follows the operating system on first load.

All original artwork, references and generation prompts are listed in [ART.md](ART.md). The runtime loads WebP images only. Captures and development checks under `proof/` and `.work/` are excluded from the starter.

## Next

I’d add a short illustrated epilogue for the people aboard the ferry. The existing harbor and fog scenes could show what the crew saw when the light came on, with one line from the knight’s sister that reflects the last choice.
