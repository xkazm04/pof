# Reshape Acorn Guard

Let the player try a turn first. Ask who leads, what counts as a win, how the world should look, how hard it should feel and which rule should surprise them. Start in `theme.json`. Save, reload the player and play at least one turn. No image generator is needed.

## Common requests

| Wish | Edit in `theme.json` |
| --- | --- |
| Rename the game | `names.game` changes the title on the board. The outer player strip reads `game.poof.json` → `title`. Poof may rewrite that manifest on copy. |
| Rename the knight | Set `names.hero` to a short name such as `Hazelnut`. The other three use `names.archer`, `names.heavy`, `names.mage`. |
| Make a fox the lead | Swap the `art` values of `squad[0]` and `squad[1]`. To start with the whole archer kit, swap the two entries instead. The first entry always starts selected on tile `1`. |
| Give the mage a longer reach | Change `squad[3].reach` from 2 to 3. `role` is the visible class label. `move`, `power` and `hp` control steps, damage per hit and starting health. |
| Move the objective | In `map`, exchange the `F` with a `.`. Any living hero that lands on it wins when `goal` is `"capture"`. |
| Hunt the raiders instead | Set `goal` to `"rout"`. The flag disappears. Keep the `F` as the captain’s guard post. `names.enemies` appears in the objective. |
| Change the prize | Rename `names.banner`, for example to `royal standard`. Use a noun phrase without “the”. The picture remains a flag. |
| Give the squad purple uniforms | Set `palette.allies` to `"#912bde"`. The uniforms, portraits, active tile, crest, captured banner and health strips take the dye. `palette.enemies` dyes the opposition. |
| Change the meadow | Use six-digit hex colors. `palette.meadow` and `palette.shade` alternate on tiles, `palette.sky` multiplies the forest and terrain, `palette.move` colors legal moves, `palette.accent` sets gold highlights and labels. `palette.background` is the clear color behind the illustration. |
| Give a new player more time | Raise `tuning.turns` from 7 to 10 or lower `tuning.enemies` from 4 to 3 to remove the captain. |
| Make the enemy hit harder | Set `tuning.enemyPower` to 1 for one more damage per hit. Negative values reduce it, with a one-damage floor. Each `raiders[]` entry also has individual stats and a literal name. |
| Make the captain chase | Remove `guard` from `raiders[3]`. With `guard` enabled, `tuning.guardRadius` limits where that foe can stop relative to `F`. |
| Change the acorn trick | `twist.extraMove` refreshes a move on landing. `twist.healing` restores health up to the hero’s maximum. Try `false` and `4` for healing only. Use `false` and `0` to hide all pickups. `names.pickup` sets the label. |
| Start at night | Set `variant` to `"dusk"`. Use `"day"` for the base map. `names.field` is the base label. Customize the second challenge in `variants[0]`. |

## Map and roster

Each string is one row, starting at the top in landscape. Keep six rows of nine characters. A phone rotates the view automatically. Leave a route to the goal.

| Mark | Meaning |
| --- | --- |
| `.` | Open ground |
| `1 2 3 4` | One start per hero in squad order |
| `a b c d` | Enemy starts in raider order. Unused starts are empty. |
| `F` | One goal or guard post |
| `*` | Single-use pickup |
| `R T B` | Impassable rock, stump or berry bush |

Use positive whole numbers for unit stats. Health reads best at 1–10. Try 1–3 steps, 1–3 reach and 1–3 power. Combat uses the sum of horizontal and vertical steps. Move and attack ranges can differ.

The available `art` keys are `mouse`, `fox`, `badger`, `hare`, `bandit`, `crow`, `boar` and `wolf`. The first four face right and use blue dye masks, the others face left and use red. Original illustrations and prompts are documented in [ART.md](ART.md).

The selected variant overrides the base map, goal, squad and raiders when supplied. Palette, names, tuning and twist values merge by key. Give each variant a unique `id` and a short `label`. The challenge button advances through them in array order. To ship just the main board set `variant` to `"day"` and `variants` to `[]`. The format marker stays `pof.starter-theme/1`.

The settings screen names the affected board if a map or value fails validation. Correct the field and reload. All boards are checked at startup, including optional variants. The path check finds a flag completely sealed in by terrain. Play through the result to check that the turn limit and enemy positions still allow a win.

## Changes that need code

| Change | Starting point |
| --- | --- |
| Add a different win condition | `battle.ts` → `move`, `hit`, `endTurn`. Update `theme.ts` validation, `hud.ts` objective and ending, and the marker in `field.ts`. |
| Add a trap, push or new pickup | `battle.ts` → `move`, `hit` and the event type. Then wire its cues in `match.ts` and `effects.ts`. Keep preview and resolution on the same rules. |
| Change enemy tactics or obstacles | `battle.ts` → `plan`, `approach`, `paths`, `targets`. Map symbols live in `theme.ts`. |
| Change controls or layout | `input.ts` for bindings, `layout.ts` for hit testing, `style.css` for the frames and responsive sizing. Update `hud.ts` prompts. |
| Replace art | Keep the filenames under `art/`, transparency and aspect ratios. The recoloring masks live in `art.ts` → `dress`. Keep all WebPs together below 1.5 MB. |

Run `node rules.test.ts` and `node match.test.ts` inside the game directory for the original scenario checks. The scripted routes assume the shipped maps and balance. Update them after intentional map changes. Recheck the first frame, a pickup, an attack, Undo and an ending in the player.
