# Reshaping Frostline

Let the player make a choice first. Find out who leads the crew, what counts as rescue, what the world looks like, how close supplies should run and what should turn up at the door. Edit [theme.json](theme.json) and reload. Keep `format` equal to `pof.starter-theme/1`. Every preset inherits the base, then overlays only the keys it names.

## Wishes and edits

| Wish | Change |
| --- | --- |
| Give the game a new title | `names.game` sets the wordmark and tab title. Keep it short. The separate player strip uses the copy’s `game.poof.json` title. |
| Play a different hero | `names.hero` and `names.role` appear in the opening, guide and journal. The coat is seen from behind. |
| Give the guide a new coat and scarf | Set `palette.coatTint` to a vivid color like `#009ca6`. Use `#00000000` to keep the printed red. [cloth.ts](cloth.ts) selects the red cloth in each picture at runtime. |
| Bring other companions | Set `names.cook` and `names.scout`. Their names carry through dialogue and endings. |
| Move the story | `names.lake` changes the meeting place. Set `goal.opening` for the first headline. |
| Set a different goal | `goal.mission` is the opening and journal objective. Use `{hero}` and `{days}` to keep it in sync. For different win rules edit `finalExits` and `outcomes` in [story.ts](story.ts). |
| Make a shorter expedition | `goal.days` accepts 3, 4 or 5. Four skips the river and aurora. Three also skips supper and the lookout, so fixing the radio can replace the flare. Every day still has two decisions. |
| Give the page a different look | `palette.background`, `surface`, `ink`, `text` and `accent` set paper, buttons, headings, prose and gold details. Use contrasting CSS colors. |
| Change the light | `palette.skyTint` overlays every landscape. Use eight-digit hex with a low final alpha, such as `#267d9b21`. |
| Rename or recolor supplies | `names.food`, `names.warmth`, `names.morale` and matching `palette` keys. Keep labels short. `palette.gain` and `palette.loss` color the trade-offs. |
| Start with less | `tuning.food`, `tuning.warmth` and `tuning.morale` are integer starting values. `tuning.capacity` sets the common cap (4–16). |
| Let gathering pay more | Raise `tuning.gather`. The river remembers the first task and improves its matching action. |
| Make nights harsher | `tuning.nightCost` prices ordinary spending. `blizzardCost` prices the gale. `finalCost` prices the last signal without special equipment. Start around 2–3 and test for a winnable route. |
| Change the difficulty menu | Append an object to `variants` with a unique `id`, a short `label` and partial `palette` or `tuning` overrides. It appears under **?**. Keep `default` for the base game. Use `[]` for Standard alone. |
| Change the twist | `names.dog` and `twist.visitor` set the name and arrival. `twist.feedCost` spends food. `twist.trailBonus` saves warmth on the search (0–2). The rescue and ending use the choice at the door. |

Amounts round to whole units. Starting supplies stay between 1 and capacity. Gains and costs range from zero to capacity. Set `twist.feedCost` to 0 to let the crew feed the dog for free. If a cost equals capacity, paying it always ends the run.

## Editing the story

For a quick test after a change, try `2132122321` for five days, `11311111` for four or `311111` for three. These rescue routes work with Standard supplies. In the shorter two, check that the last choice offers the saved flare or repaired radio respectively.

[chapters.ts](chapters.ts) holds the lines and actions in order. A line can have a condition, such as `[took('dawn', 'fish'), '...']`. A `pick` takes an ID, label, gear name, signed meter changes and an optional condition. Keep IDs stable for later references. Use the existing `gear` list to swap a button illustration without making art. [theme.ts](theme.ts) substitutes any `names` key in braces as well as `{days}`.

[story.ts](story.ts) builds one Poof decision game. Add new remembered places to `remember` and read each one later. Offer three visible actions per scene. Keep a fallback when all actions are conditional. The checkpoint after each choice checks empty meters before allowing rescue. [main.ts](main.ts) renders the story and controls. [game.css](game.css) places them. [weather.ts](weather.ts) picks crop positions and draws weather.

When changing a rule, replay it from the first morning and try the opposite choice too. Check the phone crop, meter previews, journal, zero boundary and restart. Keep the WebP folder below 1.5 MB. No remote assets or new dependencies are needed.
