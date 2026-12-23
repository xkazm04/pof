# Building and checking Briarbell

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## What’s here

Five encounters fit into one sitting. The bridge has two exits, so there are six playable locations. Leading twice in a row makes a hero tired. Early decisions can give the party a friend or an object that contributes both a modifier and an extra line later. The final choice has three different successes. At zero hearts the village falls, even if the party never reached the bell.

- [adventure.ts](adventure.ts) holds each scene and its three moves. [story.ts](story.ts) turns them into a `pof.decision-game/1` with 58 screens, including the four endings. Checks, rewards, fatigue, conditional lines, the cost of continuing and the routing all live in that game.
- [run.ts](run.ts) walks the story with `@pof-std/story-engine`. It passes the die value and outcome to `chooseOnWalk`. A miss is a decision point. Taking a reroll charges luck on either branch. Accepting a miss charges health once.
- [theme.ts](theme.ts) applies the selected preset. The base settings live in [theme.json](theme.json). Zero seed starts each trip with fresh dice. Fixed seeds replay the same sequence even if the player changes heroes.
- [main.ts](main.ts) connects to the player using the manifest ID, starts the game and exposes `window.__game` in the frame. `state()` includes the scene, phase, resources, seed, selected hero, acquired help, last throw, and endings found. The names of the found endings are saved in `auto-1`, never a run. No account is required.
- The [art](art/) comprises ten scenes and eighteen transparent portraits, frames and props. The built-in image generator and Sharp produced the 28 WebPs (1,488,672 bytes). [ART.md](ART.md) lists the prompts, references and final files. All lettering is live text.

## Engine boundaries

The decision-story framework uses the page for presentation. Native buttons give the same input paths to mouse, touch and keyboard. [view.ts](view.ts) and [book.ts](book.ts) render the story. CSS controls layout and the reduced-motion mode.

The light player exposes the story package’s public entry point. Its walk accepts a resolved roll. The detailed roll helpers and exhaustive search live in deeper modules. The starter therefore uses `@pof-std/engine-core` for the seeded d20 and one local threshold for both the shown odds and actual hit. A natural 1 always fails and a natural 20 always succeeds. The engine’s ordinary d20 comparison alone would permit 0% and 100% chances.

The story engine has no animated die. [dice.ts](dice.ts) projects a regular icosahedron on a temporary canvas and tumbles it onto the already decided face. [effects.ts](effects.ts) handles impact, weather, the bell wave and pickups. Cosmetic randomness never advances the dice. The game makes no outside requests. No Poof files were changed.

## Replay the test games

Use the light player command in [README.md](README.md) from the starter workspace. Set `tuning.seed` to the number for the run, keep `variant` at `classic` and let the game reload. Restore `seed` to `0` afterwards.

The optional local AI bridge was offline during testing. The plain player URL triggered refused requests to the host’s bridge status endpoint on port 47321. For these captures I set the player’s `bridge` URL to an inline unpaired status with no providers. The game, player and screenshot tool run unchanged. The setting is only for the test URL.

```powershell
$url = 'http://127.0.0.1:4601/?bridge=data%3Aapplication%2Fjson%2C%7B%22pof%22%3A%22pof.bridge%2F1%22%2C%22version%22%3A%220.1.0%22%2C%22providers%22%3A%5B%5D%2C%22paired%22%3Afalse%7D%23'
```

### Same dice, two different outcomes

Set seed `14070`. These inputs deliberately allow reading time. The tool’s initial click focuses the game. The timed click chooses Pip on the second trip. The capture reported ready after 1.1 seconds, 60 fps, a 16.8 ms 95th percentile frame time and no page errors.

```powershell
$keys = 'Space@6.00:0.09,Space@13.00:0.09,Digit3@16.00:0.09,Space@21.00:0.09,KeyR@28.00:0.09,Space@35.00:0.09,Digit2@39.00:0.09,Space@43.00:0.09,Space@50.00:0.09,Space@57.00:0.09,Space@64.00:0.09,Digit2@68.00:0.09,Space@72.00:0.09,Space@79.00:0.09,KeyJ@84.00:0.09,Escape@88.00:0.09,Space@90.00:0.09,Space@98.00:0.09,Space@105.00:0.09,Digit2@109.00:0.09,Space@113.00:0.09,Space@120.00:0.09,Digit2@123.00:0.09,Space@127.00:0.09,Space@134.00:0.09,Digit3@138.00:0.09,Space@142.00:0.09,Space@149.00:0.09,Space@155.00:0.09,Space@162.00:0.09,KeyJ@167.00:0.09,Escape@173.00:0.09,Space@175.00:0.09'
node tools/shot.mjs --url $url --size 1280x720 --out game/.review/two_paths --at 2,6.42,10,24,31,45,54,60,70,74,81,86,94,101,110,117,131,139,145,151,158,165,170,177 --keys $keys --click "270,432@93.5"
```

1. **On Golden Wings** at 79 seconds. Rowan duels, Oona rerolls the rescue with R, Pip dives for the key, Rowan calls in the troll’s favor, and Pip gets a natural 20 at the lock. The die shows 8, 9, 13, 13, 7, 20. Three hearts remain. Open the journal, close it and start again at 90 seconds.
2. **A Long Night** at 162 seconds, 72 seconds into the second trip. Click Pip for the mill route. Keep using Pip at the strongbox and stair despite fatigue. Accept both misses. Oona grows the rose, then Rowan misses at the bell. The first five rolls are identical to the first game. With no hearts left, the village falls. The journal holds both endings. Space starts a fresh trip.

### Final quick replay

With the same seed `14070`, the final check reached the opening in 1.2 seconds, freed the dragon, opened and closed the journal, and restarted at the bridge with three hearts, one luck and zero rolls. The screenshot tool exited successfully with no page errors, 60 fps and a 16.7 ms 95th percentile frame time. Set the seed back to zero for normal play.

```powershell
node tools/shot.mjs --url $url --size 1280x720 --out game/.review/final --at 0.6,2.4,6,8,11.5,12.9,16.5,18.3,20,22,25 --keys "Space@1:0.09,Space@3:0.09,Digit3@4:0.09,Space@4.6:0.09,KeyR@6.6:0.09,Space@8.6:0.09,Digit2@9.3:0.09,Space@10:0.09,Space@12:0.09,Space@13.4:0.09,Space@15.4:0.09,Digit2@16:0.09,Space@16.8:0.09,Space@19:0.09,KeyJ@21:0.09,Escape@23:0.09,Space@24:0.09"
```

### A Thousand Bells

Set seed `133`. Oona makes gold, Rowan frees the wolf, Oona recruits the wisp, grows the singing rose and teaches the song. The five rolls are 12, 19, 16, 17, 18. The ending arrives at 89 seconds. The capture reported ready after 1.1 seconds and 60 fps with a 16.8 ms 95th percentile frame time, with no page errors.

```powershell
$keys = 'Digit3@3.00:0.09,Space@8.00:0.09,Space@16.00:0.09,Space@22.00:0.09,Space@30.00:0.09,Digit3@35.00:0.09,Space@40.00:0.09,Space@48.00:0.09,Digit3@54.00:0.09,Space@61.00:0.09,Space@69.00:0.09,Digit3@73.00:0.09,Space@80.00:0.09,Space@89.00:0.09,KeyJ@97.00:0.09,Escape@102.00:0.09'
node tools/shot.mjs --url $url --size 1366x768 --out game/.review/sing --at 1,5,8.48,12,19,25,36,43,56,65,75,84,89.7,93,100 --keys $keys
```

## Checks after an edit

From the workspace root, run `node tools/check.mjs game --genre tabletop-rpg`. The shipped version prints `contract: ok`.

For a deeper test, open the player’s developer console, select the **game frame** at `/game/`, and run the following command. This module is separate from the playable entry point. It creates its own runs without changing the displayed game.

```js
(await import('./verify.ts')).verify()
```

Pass a variant ID to `verify('hard')` or `verify('gentle')` to test another preset. Reload first after changing files. [verify.ts](verify.ts) validates the story and visits reachable gameplay states, including available rerolls. It tries every face of each check against the printed odds and checks costs, bonuses, destinations and endings. A failed check gives the screen ID and flags.

| Preset | Poof story search states | Tested rolls | Highest displayed odds | Random hero |
| --- | ---: | ---: | ---: | ---: |
| Spring | 987 | 105,180 | 95.8% | 88.8% |
| Autumn | 865 | 78,720 | 76.7% | 59.6% |
| Frost | 552 | 43,140 | 45.8% | 28.3% |

The two right columns give calculated chances of finishing with at least one heart, using a fair d20 and spending luck on every miss. The first strategy picks the highest percentage each turn and breaks ties in card order. The other chooses uniformly among all three heroes. These figures come from weighting both possible next states at each decision by their roll probabilities. They describe the original tuning.

I also ran Poof’s full `searchGameReadings` separately against the source package. All three searches completed with no stuck or unreachable screens. All four endings were found. In Frost the six bridge and mill reroll buttons are never offered. The party starts without luck and the route into the mill pays no luck. The optional verifier counts the complete flag state, while the story search can merge equivalent states.

- The strict TypeScript check passed. The layout sweeps checked 16 victory-route states and 15 loss-route states at 76 sizes, including 320 × 480, 480 × 320 and 3440 × 1440. I also played through with touch at 390 × 844, checked keyboard focus in the book and switched on reduced motion across portrait and landscape.
- For the theme test I reloaded the same player after changing `names.hero` from Rowan to Ember, `palette.accent` from `#ffd684` to `#9eeaff` and `tuning.difficulty` from 0 to 3. The hero name changed on the card and in the favor preview. The highlights turned light blue. The first DC rose from 12 to 15 and the odds changed from 65/75/55% to 50/60/40%. Reverting the three edits restored the original screen.
- The workspace’s ignored `.review/` folder holds local playtest captures. See `final/` for the fresh run, `loop.webp` for the overview, `loss.webp` and `song.webp` for alternate endings, and `theme-before.png` and `theme-after.png` for the three theme changes. These files are unnecessary for play.

## Next idea

Give the party a choice of one keepsake at the mill. A spare length of rope could help Pip now, or a vial of lamp oil could light the bell chamber and let Oona rest. I would test that against the wolf route’s win rate before adding another reward.
