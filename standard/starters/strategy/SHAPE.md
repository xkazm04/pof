# Reshaping Bramblekeep

Start in [theme.json](theme.json). Edit one thing, reload and play the first petition. A change to this file will be present on the next load. Keep `format` at `pof.starter-theme/1`. There’s no need to generate images.

## Hero and court

| If the player wants to… | Change |
| --- | --- |
| Rule as a new character | Put the full form of address in `names.hero`, such as `Warden Moss`. It appears under the kingdom name, in the opening petition and in endings. |
| Rename the kingdom | Set `names.game`. Match `title` in `game.poof.json` if you also want the player’s status strip to change. Keep the manifest ID chosen by Poof. |
| Rename a visitor or change their job | Edit `names.fox` and `court.fox.office` for Hazel. The other keys are `badger`, `owl` and `hare`. |
| Put the owl in charge of the harvest | Swap `court.fox.portrait` with `court.owl.portrait`. These are WebP basenames. Also swap the names if the character should keep their old name. |
| Rename the supplies | Edit `names.gold`, `names.grain` and `names.trust`. Preserve the keys. Check [petitions.ts](petitions.ts) for references to specific crops, coins and food. |

## Goal

| If the player wants to… | Change |
| --- | --- |
| Protect a reserve | Raise `goal.minimum` to `2` to lose if any stock ends **any** week below 2. `goal.title` is the first part of the objective line. |
| Seek a perfect winter | Change `goal.lanternAt`. Each resource at or above this number earns a lantern on victory. Try 4 for a gentler target or 6 for a challenge. |
| Change the number of weeks | Add or remove a petition in `petitions()` before the last one. The final petition writes `crossing`, which selects the victory. Recheck the conditions of later choices and the timing of the frost. |

## Look

| If the player wants to… | Change |
| --- | --- |
| Fly a different banner | Set `palette.accent`, for example `#14645b`. This colors the crown standard, date ribbon and keyboard focus. |
| Change the court colors | Edit `palette.background` for the top bar and name plate, `button` for choices, `gold` for lettering and `ink` for the parchment text. Use six-digit hex colors. |
| Recolor the meters and forecasts | Edit `palette.bars.gold`, `palette.bars.grain`, `palette.bars.trust`, `palette.gain` and `palette.cost`. Preserve readable light text against dark buttons. |
| Change the season or scenery | Set `names.season` for the ribbon. [style.css](style.css) uses `.valley` and `.winter` for the two views. The painted scenery and costumes keep their original colors. |
| Replace art they own | Use the same WebP file names under `art/`. Keep the background pair aligned, the portraits transparent and the entire folder under 1.5 MB. [ART.md](ART.md) lists the originals. |

## Difficulty

| If the player wants to… | Change |
| --- | --- |
| Start richer | Raise `tuning.gold` from 7 to 9. `tuning.grain` and `tuning.trust` work the same way. Keep starting values between `goal.minimum` and `tuning.capacity`. |
| Stockpile more | Increase `tuning.capacity`, the shared cap and number of segments on each meter. Keep numbers integral. |
| Make a ruling cheaper | Set `tuning.effects.hire.gold` to `-2` to hire reapers for two Gold. Positive entries give resources, negatives spend them. The preview shows the actual change after frost and limits. |
| Offer another mode | Copy an entry in `variants` and give it a unique `id` and `label`. The gear menu lists them in order. Entry zero starts automatically. Its empty `palette` and `tuning` inherit the base values. Overrides are shallow, so copy the whole `bars` or `effects` object if replacing it. |

## Twist and story

| If the player wants to… | Change |
| --- | --- |
| Face frost sooner | Move `twist.week` from 6 to 4. Snow and upkeep start together, before that week’s ruling. `twist.name` names the event. |
| Have a mild winter | Set `twist.grainPerWeek` to 0 for snow without upkeep. To change which resource is spent, edit `grainDue()` and `newSeason()` in [kingdom.ts](kingdom.ts) and the explanations in `main.ts`. |
| Change an offer or make a favor matter later | Edit a tuple in `petitions.ts`. A choice holds an effect ID, button label, chronicle sentence and optional condition. A petition’s `remember` key records the chosen ID. For example, `recall('bridge', 'ferry')` opens the fishing offer in week six. |
| Rewrite the outcome | Edit `endings()` in `kingdom.ts`. Give an ending one text, or make its lines depend on an earlier decision as in The Free Fleet. The loss routes check stocks that fell. The final `wins` routes then read `crossing` in order. Keep an unconditional last route. |

The header fits longer names automatically. For good legibility on small phones, aim for a kingdom name under 20 characters and a resource name under 8. Use one or two sentences per speech and aim for three available choices at every visit. Test a narrow screen as well as a landscape one. See [NOTES.md](NOTES.md) for the full route check.
