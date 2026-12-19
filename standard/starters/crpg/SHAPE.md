# Reshaping Bellwatch

Start with the player’s wish. Edit [theme.json](theme.json), save, then reload the player. A fresh game starts directly in the courtyard. Keep `format` equal to `pof.starter-theme/1`. No new images are needed for the changes below.

## Hero

| Wish | What to edit |
| --- | --- |
| “Give me a new name and job.” | Set `names.hero` and `names.calling`. Short names fit best on phones. |
| “Make me a diplomat.” | Raise `tuning.voice` from 2 to 4. Set `tuning.steel` to 2 for a trade-off. |
| “Make me a veteran with a named sword.” | Edit `names.blade`, `tuning.steel` and `tuning.startTonics`. A strike deals Steel damage. |
| “Change who I meet.” | Edit `names.elder`, `names.warden` and their lines in `story`. Write the first conversation in `story.elder` and `story.elderClue`. The return visit uses `story.elderProof`, `story.elderVoice` or `story.elderDuel` according to how you passed. |

## Goal

| Wish | What to edit |
| --- | --- |
| “Call the ferry instead of guiding villagers.” | Set `goal.title`, `goal.reason`, `goal.atRope`, `goal.ring`, `goal.ending` and `goal.epilogue`. Keep the bell as the physical signal. Match your plea and persuasion line in `goal.plea` and `goal.argument`. |
| “Give me clearer hints.” | `goal.start` gives the first instruction. After meeting the warden, `goal.seek` prompts a search and `goal.ready` signals enough evidence. `goal.open` replaces them when the warden yields. The journal adds hints in `nextStep` in [display.ts](display.ts). |
| “Rename the whole place.” | Edit `names.game`, `names.outpost`, `names.village` and `names.bell`. The outer player’s title lives separately in `game.poof.json`. Leave its ID as assigned by Poof. |

Use any key from `names` in braces in a story line. For example, `The road to {village} opens at dawn.` follows later renames automatically. Keep spoken lines short enough for about two lines on desktop. The decision tree and button text live in `dialogue.ts`.

## Look

| Wish | What to edit |
| --- | --- |
| “I want a turquoise scarf.” | Try `palette.scarf` equal to `#24c9b9`. [textures.ts](textures.ts) applies it to the portrait, idle, attack, parry, running and bell poses. |
| “Give me different interface colours.” | Adjust `palette.background`, `palette.ink`, `palette.accent` and `palette.health`. Use six-digit hex colours. Keep text bright against the dark panels. |
| “Cool down the courtyard.” | `palette.world` multiplies the daylight scenery, with white for the original. `palette.sunlight` colours flame effects and leaf highlights. `palette.spirit` colours counters and the second toll. |
| “Try a ready-made style.” | Change `variant` from `dusk` to `frost` or `story`. The first is a harder winter vigil, the second is gentler. The pause menu shows the preset’s label. |
| “Change what drifts through the air.” | Set the selected entry’s `weather` in `variants` to `leaves`, `snow`, `fireflies` or `clear`. [stage.ts](stage.ts) draws these effects. The browser’s reduced motion setting turns them off. |

Each entry in `variants` has an `id`, a readable `label` and optional `palette` and `tuning` overrides. [theme.ts](theme.ts) applies the matching entry over the base values at startup. Choose `dusk` for direct edits or change the selected entry’s override. Use unique IDs.

## Difficulty

| Wish | What to edit |
| --- | --- |
| “Give me more health.” | Set `tuning.maxHp` to 18. A fresh run starts full. |
| “Make fights shorter.” | Lower `tuning.wardenHp` from 24 to 18. `tuning.heavyBonus` adds damage to a lunge on top of two strikes. |
| “Change his attack pattern.” | Edit `tuning.intents` in order. Each object has a short `name` and nonnegative `damage`. Keep at least one entry. Zero gives a safe recovery turn. The sequence repeats. |
| “Reward defensive play.” | Increase `tuning.block` or `tuning.counter`. Two parries stack. A full block against a positive hit earns one counter. |
| “Make supplies stronger.” | Change `tuning.heal`, `tuning.chestTonics`, `tuning.pinBonus` and `tuning.bladeBonus`. Change `names.pin` and `names.potion` for the item names. |
| “Require more investigation.” | Change `tuning.voiceCheck`, `tuning.elderBonus` or `tuning.graveBonus`. Maximum Voice is base Voice plus elder, grave and pin bonuses. The grave and pin together also give an independent proof route. |
| “Move faster.” | `tuning.walkSpeed` is in world pixels per second. Try 275. |

Use positive whole numbers for health, speed and base attack. Keep bonuses and item counts nonnegative. Check that the player can survive a duel. Try a fight and a conversation after any balance change.

### Balance examples

These are winning sequences with the starting equipment. Each column is a round. A lunge costs both AP. Other actions cost one each.

| Variant | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| `dusk` | Strike, parry | Parry twice | Lunge | Lunge | Strike |
| `frost` | Parry, strike | Lunge | Tonic, strike | Lunge | Lunge |
| `story` | Lunge | Lunge | Lunge | | |

Two opening lunges lose the duel on `dusk` and `frost`. Use that as a quick check when making reckless attacks less risky.

## Twist

| Wish | What to edit |
| --- | --- |
| “Make the hidden ending available to everyone.” | Set `twist.needsElder` to `false`. For a single bell choice, set `twist.enabled` to `false`. |
| “Change the meaning of the second toll.” | Edit `twist.hint`, `twist.secret`, `twist.choice`, `twist.ending` and `twist.epilogue`. The extra procession appears in `Stage.afterDark` in [stage.ts](stage.ts). |
| “Tell a different story at the grave.” | Match `story.grave`, `story.inscription`, `story.guard`, `story.appeal`, `story.proof`, `story.recognition`, `story.persuaded` and `story.parting`. Use `story.defeated` and `story.loss` for the two duel outcomes. |

## When a wish needs code

* [adventure.ts](adventure.ts) owns the run, item rewards, checks, battle timing and endings. Add a new fact to `newRun()`, set it from a reply in `dialogue.ts`, and read it in the later choice. Keep older saves in mind.
* [courtyard.ts](courtyard.ts) owns interaction sites, approach points and footprints. Move the matching art in `Stage.decorate` too. Positions are relative to a 1280 × 720 scene, with feet at the sprite origin.
* [controls.ts](controls.ts) maps keys and tap coordinates. [main.ts](main.ts) dispatches commands, advances the clock and handles host saves. [sound.ts](sound.ts) synthesises the cues.
* [display.ts](display.ts), [style.css](style.css) and [touch.css](touch.css) render the panels and controls. [art/](art/) contains the original WebP sheets. Keep all pictures together under 1.5 MB.
* [tests/routes.test.ts](tests/routes.test.ts) exercises the shipped balance and navigation. Update its route expectations if you deliberately change the rules.
