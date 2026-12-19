# Reshape Starfall Express

Let the player finish a run first. Ask who they want to play, what they want to achieve, the desired mood, how forgiving it should be and what surprise the ticket should hold. Edit `theme.json` and reload the player. Keep `format` set to `pof.starter-theme/1`. Every field below is local.

## Common wishes

| Theme | Wish | Edit |
| --- | --- | --- |
| Hero | Play as someone else | `names.hero` changes the passenger addressed in dialogue, on the ticket, in the journal and in the signature. |
| Hero | Rename the stranger | `names.conductor` changes the ribbon, goal and dialogue. Keep the token `{conductor}` in `goal`. |
| Hero | Change the passenger’s backstory | In `home.bakery`, `home.pier` or `home.job`, edit `reply`, what she remembers in `memory` and both closing callbacks, `together` and `trade`. Keep the key names stable even if the bakery becomes a flower shop. |
| Hero | Change their relationship | Rewrite `opening`. The greeting and all `home` lines can insert `{hero}`, `{conductor}` and `{repeatCount}`. Edit the `s-2` responses in `story.ts` under `middle`. Give the speaker a different reason to recognize the passenger. The hero is seen through their replies. |
| Goal | Give the story a new title | `names.game` sets the title inside the frame and story document. For a manually renamed player listing, also set `title` in `game.poof.json`. Poof may rewrite the latter when copying. |
| Goal | Move the trip | `names.platform` and `names.destination` move the departure and arrival labels. For a new setting, also edit references to the bay, pier, bakery and train in `story.ts`. |
| Goal | Build courage instead of trust | Change `names.meter` and `goal`. Adjust which replies earn points in `story.ts` by moving `trust(1)` to the courageous replies. Leave the internal flag name stable. |
| Goal | Rename the three outcomes | `names.together`, `names.trade` and `names.alone` appear on the ending screens and in the journal. Edit the closing words in `story.ts` under `endings`. |
| Look | Change the ribbon and ticket numbers | `palette.accent` sets both, plus the pressed settings controls. Pick a dark color against light paper. |
| Look | Change the dialogue and controls | Use `palette.text` for light dialogue, `gold` for the crest, stars and highlights, `background` for the backdrop and tool buttons, `paper` for ticket tint and `ink` for their lettering. |
| Look | Make a new lighting preset | Copy an object in `variants`. Assign a unique `id`, a short `label` and a `palette` of overrides. `skyHue` uses degrees and `brightness` is a multiplier. The first entry opens by default. Keep at least one entry. Select others in Settings. |
| Look | Recolor the artwork without painting | `tuning.skyHue` rotates the platform hues. `tuning.uniformHue` rotates the entire conductor cutout, including skin, so start with small changes. Fixed ending paintings keep their original light. For fewer fireflies change `tuning.fireflies` from 26 to 8, or 0 to switch them off. |
| Difficulty | Make it easier to travel together | Lower `tuning.trustNeeded` from 4 to 3, or change `tuning.startingTrust` from 0 to 1. Both are whole numbers. Trust stays between zero and the target. |
| Difficulty | Require a perfect conversation | Set `tuning.trustNeeded` to 5 and `tuning.startingTrust` to 0. Five decisions precede the final one. Each can earn one star. The supported target is 1–5. |
| Difficulty | Give readers control over pacing | `tuning.letterDelayMs` sets 0–65 milliseconds per letter. Zero reveals every line instantly. The opening is always immediate. The clock in `main.ts` is scripted. |
| Twist | Change the warning from the future | Edit `twist.message` and `twist.signature`. `{hero}` inserts the passenger name. Also change `twist.repeatCount` to alter how many journeys Mira remembers. |
| Twist | Make the signature matter | Set `twist.sharedFare` to `false`. A full meter now also needs “Let’s add your name.” at `s-5`. The `join` condition and the locked note in `story.ts` handle this. |

For a quick first pass keep names under 12 characters, the title under 20, the objective under 35 and the message around 30. These are layout suggestions. Review longer replacements on a phone and shorten or adjust sizing if needed. The hand-painted border and metallic trim stay fixed. No text is inside the art.

## Changing the story

`story.ts` creates a `pof.decision-game/1` document and passes it through `@pof-std/story-engine`. `reply` takes an ID, destination, player-facing label and optional changes. `remember` writes a value from a declared flag domain. `say` adds a line with an optional condition. Use the existing poses `neutral`, `glad`, `surprised` or `sad`.

| Screen | Function |
| --- | --- |
| `s-1` | First impression. `opening` selects a response and a special question at the bell. |
| `s-2` | The passenger’s `home` affects the next speech and the epilogue. |
| `s-3` | The time loop surfaces. `callback` provides the answer unique to your opening. The `bell` flag determines her reaction. |
| `s-4`, `s-11` | Inspect the paper and read the letter. Continue along `next` routes. |
| `s-5`, `s-6` | Set a `plan` and an `excuse`. Both affect what she says. |
| `s-7` | The last call. Check `join` for the shared ride. Always keep an ungated way out. |
| `s-8`, `s-9`, `s-10` | Ride together, trade places or board alone. The journal stores discovered screen IDs. |

Keep a screen’s ID when rewording it. Use a fresh `s-N` ID for a new screen. Register the time in `main.ts` and add it to `middle`. The page expects a single spoken line after conditions resolve, except for the special letter and epilogues. Keep the visible choice count between one and three. If you expand it, update number shortcuts, ticket layout and hints in `main.ts` and `game.css`.

## Check a remix

With the player open, choose the game iframe in the browser developer console. Run

```js
(await import('./verify.ts')).verify()
```

This optional check validates the story, follows all reply sequences and checks every exit, ending and declared choice. It assumes an acyclic script. The time loop here is an ending with a replay button. The original graph has 518 complete paths. If the count changes, check the intended locks and try the three routes in [NOTES.md](NOTES.md).

`main.ts` binds story state to the page, `journal.ts` handles local preferences and the host-backed collection, and `effects.ts` plus `motion.css` control animation. Layout lives in `index.html` and `game.css`. If replacing a picture, keep its name in `art/`, its transparent edges if applicable and the 1.5 MB total budget.
