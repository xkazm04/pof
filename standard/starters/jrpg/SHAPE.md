# Reshaping Dawnchord

Start with `theme.json`. Save, then reload the player. The game expects `pof.starter-theme/1` and reads the palette, dyes, names, tuning, goal, attacks, twist, variant and variants fields at startup. Keep the keys in English and edit their values. The artwork contains no words or numbers.

## Hero

| Wish | What to change |
| --- | --- |
| Name the lead after me | `names.hero` labels the knight in portraits, attack cues and enemy forecasts. `names.mage` and `names.healer` rename the other two. |
| Give the mage a huge spell | Raise `tuning.mage.special` and rename `names.star`. The equivalents are `hero.special` and `names.blade` for the knight, `healer.special` and `names.bloom` for the healer. |
| Start with a tougher party | Each of `tuning.hero`, `tuning.mage`, `tuning.healer` has `hp` (maximum and initial), `mp` (initial), `attack` and `special`. Use whole numbers. |
| Change the action names | `names.attack` and `names.guard` label the two common moves. Keep hero names short and move names to about 12 characters. |

## Goal

| Wish | What to change |
| --- | --- |
| Give the battle a new title and villain | `names.game` appears at pause and at the ending. Set `names.boss` and `names.epithet` for the enemy banner. The Poof strip uses `title` in `game.poof.json`. |
| Set a new deadline | Edit `tuning.rounds`. The last party member still gets to finish the round, including a team attack. Change `goal.objective` to fit. The tokens `{rounds}` and `{boss}` fill automatically. |
| Write new endings | Edit `goal.victory`, `goal.defeat` and `goal.timeout`. All goal lines accept `{hero}`, `{boss}` and `{rounds}` (the limit). Try `{hero} broke the curse of {boss}.` For a different victory condition edit `resolve` and `nextRound` in `battle.ts`, then update the text and tests. |

## Look

| Wish | What to change |
| --- | --- |
| Turn gold selections into silver | Set `palette.accent` to a light hex color such as `#b9ecff`. It colors the cursor, active portrait, timing zone and team magic. |
| Repaint the interface | Set `palette.background`, `palette.panel` and `palette.text`. Meter colors are `hp`, `mp` and `danger`. Use six-digit hex colors. See `style.css` for spacing and fonts. |
| Change each caster’s magic | `palette.blade`, `palette.star` and `palette.bloom` feed the seals, cast labels and magic effects. |
| Give the cast a different color scheme | In `dyes`, set `hero` (scarf), `mage` (violet clothing and hair), `healer` (mint accents) or `boss` (wings) to a saturated six-digit hex color such as `#238eff`. Leave empty for original art. `art.ts` remaps matching hues at load time and keeps the shading. Check portraits and the ending for similar colors that might also shift. |
| Replace a portrait or backdrop | Keep the filenames under `art/`. Portraits are square `face-hero.webp`, `face-mage.webp` and `face-healer.webp`. `sky.webp` and `eclipse.webp` are matching panoramas with the terrace about 62% down. `stage.ts` places the sprites and alternative `-cast` poses. |

## Difficulty

| Wish | What to change |
| --- | --- |
| Make a quick easy or expert version | Set the top-level `variant` to `mercy`, `standard` or `umbra`. Each entry in `variants` applies its palette, dyes, tuning and twist overrides after the base settings. Use `standard` while editing the base. |
| Keep the fight short | Lower `tuning.bossHP`. To reduce all incoming damage, set `tuning.bossPower` to e.g. `0.8`. |
| Give me more time to block | In `tuning.timing`, `windup` sets the target frame, `clean` and `perfect` are the half-widths in frames at 60 Hz. Keep `perfect < clean < windup`. In-game assist multiplies only `clean` by `assistScale`. `goodBoost` and `perfectBoost` multiply power, while `goodBlock` and `perfectBlock` are fractions prevented. |
| Recharge magic faster | Raise `tuning.attackGain` or `tuning.guardGain`. Keep `specialCost` between 1 and `maxMP`. Set `guardBlock` between 0 and 1. |

### Make a fourth preset

Add the following object to the `variants` array, separated from its neighbors by a comma. Set the top-level `variant` to `"knight"`. This gives the lead a blue scarf and 150 HP, widens the bonus zone and leaves all other stats unchanged. Set `variant` back to `"standard"` to undo it.

```json
{
  "id": "knight",
  "label": "Knight",
  "tuning": { "hero": { "hp": 150 }, "timing": { "clean": 12 } },
  "dyes": { "hero": "#208bff" },
  "palette": { "accent": "#8fdaff", "blade": "#208bff" }
}
```

To check your edits, reload the player and compare the lead’s scarf, HP, starting MP and special cost. The pause menu shows the preset label. A single stat override keeps the other values from the base theme.

## Twist

| Wish | What to change |
| --- | --- |
| Turn the combo into a pure damage move | Disable `twist.chorusStuns` and increase `tuning.chorusDamage`. Rename the move in `names.chorus`. |
| Make every knockout permanent | Set `twist.bloomRevives` to false. Bloom will heal living heroes only. |
| Make the eclipse start sooner | Raise `tuning.phaseAt` from 0.5 to 0.7. Crossing the threshold changes the sky and attack list at the start of the next round. Edit `names.phase` for the announcement. |
| Make the dragon hunt the healer | Edit a move in `attacks.sunset` or `attacks.eclipse`. Each nonempty list loops in order. Set `target` to `hero`, `mage`, `healer` or `all`, then change `name` and `power`. A fallen target redirects to the first living hero at the start of the round. Reviving someone leaves the announced target unchanged. |

For a fourth character or a second enemy, change the fixed roster and targeting in `battle.ts`, turn sequencing in `director.ts`, the formation in `stage.ts`, effects in `effects.ts` and party layout in `hud.ts` and `style.css`. Check the first round, both endings and a phone-sized screen after a major change. `battle.test.ts` checks the shipped balance and may need new expected outcomes for a deliberately different ruleset.
