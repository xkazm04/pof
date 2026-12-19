# Reshaping The Ember Trail

Let the player make a few decisions before asking what to change. A useful starting question is “Who should meet you at the pass, and what should it cost to bring them along?” Find out what the hero wants, how the world should feel, how hard the trade-offs should be and what the player should discover at the top.

Start in `theme.json`. Preserve `format` as `pof.starter-theme/1`. Use valid JSON and reload after editing. A reload starts at the pass. Editing the story starts a fresh ending collection. Palette changes alone keep the collection.

For a tested example, set `look.hero` to `"hare"`, `look.variant` to `"glacier"`, `names.hero` to `"Mira"` and `twist.curse` to `false`. Give the solo ending a new title in `twist.released`. The hero now starts as a blue-cloaked hare and can earn the keeper’s post without changing shape.

## Hero

| Player wish | Edit |
| --- | --- |
| “Make me the keeper” | Set `names.hero` and `names.role`. These appear beside the portrait, in the party book or in dialogue. Keep the hero name short enough for a phone, ideally 10 characters or fewer. |
| “Let me start as a rabbit” | Change `look.hero` from `"hero"` to `"hare"`. This swaps both the traveler and portrait. Turn off `twist.curse` to avoid a second transformation. |
| “Give my companions different names” | Change `names.fox` and `names.owl`. The bridge guard uses “Sir” in `story.ts` in the `bridge` scene. Keep titles out of the name. |
| “I’d like a new title” | Edit `names.game` for the settings heading and browser frame. Set `title` in `game.poof.json` for the player strip and `<title>` in `index.html` for the pre-load text. Leave the copy’s manifest ID alone. |

## Goal

| Player wish | Edit |
| --- | --- |
| “Name the ferry after my village” | Set `names.ferry` without “the”. The endings supply the article. |
| “Give me a different mission” | Set `goal.title` for the top objective, `goal.opening` for the first sentence and `goal.mission` for the book. Match `goal.victory` and `goal.defeat` to the result. A new premise beyond a river rescue also needs the passages and choices in `story.ts`. |
| “Make the whole party essential” | In `story.ts`, keep the `together` road, redirect the `solo` and `focus` roads to appropriate lesser outcomes, and update the ending prose. Preserve `return` so players without the party can finish. Remove any unreachable endings and repeat the route checks. |

## Look

| Player wish | Edit |
| --- | --- |
| “Make it icy” | Set `look.variant` to `"glacier"`, `"blossom"` or the base `"sunset"`. The settings menu builds its color choices from `variants[]`. Copy an entry with a unique `id`, a `label` and a `palette` override to add another. |
| “Use my colors” | Set `palette.background` and `palette.card` to dark colors. Use light values for `accent`, `text`, `muted`, `gain` and `cost`. The active variant overrides matching keys. The base variant has no overrides. |
| “Change the red cloak or the sky” | Try `look.cloakHue` at 95 and `look.skyHue` at -20 using JSON numbers in degrees. A filter in `index.html` targets the red cloth. The sky setting shifts the whole landscape. A variant can override either value. For a hue change, also revise any color words in `twist.transformed` and `story.ts`. |
| “Change the scenery without making pictures” | In `story.ts` change a scene’s second argument to an existing backdrop stem such as `camp` or `pass`. Check the placement in `stage.ts` and weather in `effects.ts`. The ground is at 83% of the image height. |
| “Use bigger text” | Adjust the `#lines`, `#title` and `.choice strong` rules in `game.css`, including the compact media queries. Test portrait and landscape. |

## Difficulty

Use nonnegative integers. These three settings keep all six endings and at least two playable choices on every page. Start from the default theme for each row and edit only the keys listed. Of the 54 ways to reach the tower, the last column counts how many allow lighting the beacon without giving up the keeper’s life.

| Feel | Values inside `tuning` | Can light it |
| --- | --- | --- |
| Gentle | `startingSparks` 5, `stormCost` 1 | 50 of 54 |
| Default | Keep the original values | 35 of 54 |
| Demanding | `campYield` 1, `stormCost` 3, `soloCost` 4, `prismCost` 5 | 18 of 54 |

When changing one value at a time, all six endings stayed reachable in tests of starting sparks from 2 to 5, capacity from 4 to 6, shared cost from 1 to 3, storm cost from 0 to 4, and camp yield from 0 to 3. Starting with just one spark or raising the shared cost to four closes the three-keeper ending. With two starting sparks a player who recruits both friends and grabs the prism can run out of options at camp except for banking coals. Set `signalCost` and `buoyCost` to 0 as well to keep a second option available. Check combinations separately.

| Player wish | Edit |
| --- | --- |
| “Start with more fuel” | Raise `tuning.startingSparks` from 3 to 4. Keep it between 0 and `tuning.capacity`. The five flame slots use `capacity`. A capacity of 4–6 works best on phones. |
| “Make recruiting cheaper” | Lower `tuning.foxCost` or `tuning.owlCost`. To allow both companions on the direct route, keep their combined price within the starting supply. |
| “Reward going alone” | Increase `tuning.forage` for the high road. `tuning.crystalYield` is the base mine reward and `tuning.foxBonus` adds to that when following the fox. |
| “Make storms less punishing” | Lower `tuning.stormCost` for the exposed climb. `tuning.buoyCost` is the price of marking the river from the map route. `tuning.campYield` adds sparks when banking coals and `tuning.signalCost` sets the price of leaving the camp signal. |
| “Make teamwork matter more” | Reduce `tuning.sharedCost` or increase `tuning.soloCost`. The prism option uses `tuning.prismCost`. Keep all three within capacity, normally `sharedCost < soloCost < prismCost`. Update the numbers in README.md. |

## Twist

| Player wish | Edit |
| --- | --- |
| “Remove the curse” | Set `twist.curse` to `false`. This changes the journal warning, the last dilemma, the solo ending and its sprite. `twist.released` is the new solo ending title. |
| “Rewrite the spell” | Edit `twist.warning` and `twist.transformed`. For a different consequence also change `s-9` in `story.ts` and `heroForm` in `stage.ts`. |
| “A different price for running out” | Edit `twist.lastOffer` and `twist.watch`. Change the `watch` road, the `lastOffer` condition and the `s-13` ending in `story.ts` for rules beyond the wording. |

## Code map and checks

- `story.ts` builds one `pof.decision-game/1` document. Each passage is a text string with an optional condition. Each `road` has an ID, title, icon, hint, target, effects and optional condition and lock explanation. Use unique IDs. `ui.ts` lists the available inventory icons in sheet order.
- `journey.ts` asks the engine which lines and choices are available. It previews actual spark changes, including the capacity limit. The `s-7` descent immediately follows an engine route to the shore outcome. The tower offers are decided by the graph.
- `stage.ts` arranges portraits and actors. `effects.ts` handles weather and feedback. `main.ts` connects the player, keyboard, touch and ending collection. `book.ts` contains party notes, the journal and settings. The chapter count and Roman numerals live in `journey.ts` and `stage.ts`.
- For a new companion, add a role, a finite status flag, a recruitment choice and a later payoff. Update `party` in `journey.ts`, the cast in `stage.ts`, the party page in `book.ts` and the art in `art/`. Keep art local, text-free and under 1.5 MiB in total.
- After changing the graph or difficulty, open the player’s game frame console and run `(await import('/game/verify.ts')).verify()`. This optional authoring check walks the routes, lists example number keys and reports unreachable scenes and choices. The default has 117 routes and an empty `problems` list. `tower` reports the counts in the difficulty table. `singleChoiceExamples` gives one way to reach each page that offers only one action. It is empty by default.
- After editing, play through the first and last choices on both desktop and phone. Confirm costs match the preview and both the success and loss routes in [NOTES.md](NOTES.md) still make sense.
