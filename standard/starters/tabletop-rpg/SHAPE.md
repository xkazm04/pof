# Reshape Briarbell

Let the player try the bridge first. Then ask who leads, what the party must accomplish, how the world should look, how forgiving the dice should be, and what the party should discover at the end. Use the existing art for a first pass.

Start in [theme.json](theme.json). Save and reload the player to begin a fresh game. Keep `format` equal to `pof.starter-theme/1`. Every three-entry list uses the card order **hero, scout, mage**, indexed from zero.

## Hero

| The player wants… | Edit |
| --- | --- |
| “Make Rowan my hero.” | Change `names.hero`. The two companions use `names.scout` and `names.mage`. Keep names short enough for the card. |
| “I’m a sword dancer.” | Set `party[0].role`, `party[0].skill` and `party[0].bio`. The role and bio appear in the journal. Set `tuning.bonus[0]` for the actual skill modifier. |
| “Put the owl in charge.” | Swap `party[0].portrait` and `party[2].portrait`. The existing portrait stems are `fox`, `raccoon` and `owl`. Swap the corresponding names and character details as desired. Adjust actions and species references in [adventure.ts](adventure.ts) too. |
| “Give my knight a different coat.” | Set `party[0].hue` in degrees. Use `palette.fox` for the name color of the fox token, likewise `raccoon` and `owl`. The hue shifts the whole token, including its rim. |

## Goal

| The player wants… | Edit |
| --- | --- |
| “Name the adventure.” | Change `names.game` for the game frame. The light player’s own strip uses `title` in [game.poof.json](game.poof.json). Leave the starter's manifest ID alone. |
| “Save my hometown.” | Set `names.village`, the short always-visible `names.goal`, and the journal’s `names.peril`. Use `{hero}`, `{scout}`, `{mage}` and `{village}` inside story lines to keep names in sync. |
| “Wake the valley instead of ringing the bell.” | Change the goal and peril, then `twist.reveal`, `twist.finalMoves` and `twist.endings`. Rewrite the bridge and belfry references in `encounters()` in [adventure.ts](adventure.ts). For a different victory condition, edit the result routes in [story.ts](story.ts). |

## Look

| The player wants… | Edit |
| --- | --- |
| “Make the board moonlit.” | Try `look.tint` = `#5885cc99` and `look.saturation` = `0.85`. Tint uses eight hexadecimal digits with opacity last. The last two digits `00` turn it off. `look.sceneHue` rotates all backgrounds in degrees. |
| “Make it snow.” | Set `look.weather` to `snow`. Use `leaves`, `petals` or `none` for the other options. [effects.ts](effects.ts) gives the song ending rose petals and keeps falling particles outside. Reduced motion turns these effects off. |
| “Change the lettering and frames.” | Set `palette.accent` for highlights, `paper` for light text, `ink` for the main button label, `panel` for card and journal tint, and `background` for the dark wash. `good` and `bad` color outcomes. `look.frameHue` rotates the painted trim and button in degrees. |
| “Start in spring.” | Set `variant` to `gentle` for Spring, `classic` for Autumn or `hard` for Frost. Each `variants[]` entry has a unique `id`, a visible `label` and optional overrides in `palette`, `look` and `tuning`. [theme.ts](theme.ts) merges each group one level deep. Arrays and the targets object are replaced whole. Check for an active override if a base edit seems to do nothing. |
| “Move the controls or change their size.” | [game.css](game.css) owns the column width, type sizes, compact landscape rules and stacked portrait layout. [view.ts](view.ts) creates the cards and result screen. |

## Difficulty

| The player wants… | Edit |
| --- | --- |
| “Give me one more chance.” | Set `tuning.hearts` to 4. It controls starting and maximum health. Set `tuning.luck` to 2 for a second starting reroll. For the phone layout, use 1–4 hearts and 0–3 luck. |
| “Make all checks harder.” | Raise `tuning.difficulty` by 2 for a ten-percentage-point drop on most d20 checks. Natural 1 and 20 keep odds between 5% and 95%. Use whole numbers throughout tuning. |
| “Make the duel easier.” | Lower `tuning.targets.bridge[0]` from 12 to 10. The other target arrays use `wolf`, `mill`, `stair`, `gate`, `bell`. Each number is the DC before the global difficulty adjustment. |
| “Let the party’s choices matter more.” | Increase `tuning.assist` from 6 to 8. This adds two more points when a specific ally or treasure helps. `tuning.bonus` holds each hero’s base skill. |
| “Replay those same dice.” | Copy the number at the end of the journal to `tuning.seed` and reload. Each roll, including a reroll, uses the next face. Use `0` for a fresh seed each game. |

## Twist

| The player wants… | Edit |
| --- | --- |
| “Let a hero keep leading.” | Set `twist.repeatPenalty` to 0 to remove fatigue. The default 4 costs 20 percentage points on most checks. |
| “What if the dragon were a thief?” | Change `twist.reveal`, all three `twist.finalMoves`, and `title` and `text` under `twist.endings.ring`, `free`, `song` and `lost`. Follow through in the `bell` moves in [adventure.ts](adventure.ts). |
| “Let the mage discover the mill.” | Move `to: 'mill'` from the scout’s bridge move to the mage’s. Update both moves’ `stake`, `hit` and `miss` prose. A successful move takes its `to` override. A miss takes the chapter’s `next` after paying one heart. |
| “Give the wolf a different job.” | Move `'wolf'` between moves’ `aid` arrays. Keep both rescues’ `boon: 'wolf'` and revise the promised benefit in `stake`, `fullStake` (shown at full health) and the matching `callbacks` line in [story.ts](story.ts). |

## Beyond a theme edit

[story.ts](story.ts) compiles the encounters into a Poof decision game with bounded flags, checks, result screens, rerolls and conditional routes. [run.ts](run.ts) walks it. [main.ts](main.ts) maps locations to art and binds the controls. [book.ts](book.ts) contains rules and journal copy. [dice.ts](dice.ts) and [effects.ts](effects.ts) handle the throw and visual feedback.

For an extra chapter, add a unique chapter ID spaced at least 100 from the others, a target row, a picture mapping, and incoming and outgoing routes. Update the count and markers in `eyebrow()` in [view.ts](view.ts). Reuse an existing backdrop to keep the size down. A different creature or composition needs new art. The illustrated group in the endings is part of the landscape.

Check narrow and wide layouts after longer copy changes. Play both sides of any changed check, including a miss with no luck left. See [NOTES.md](NOTES.md) for reproducible paths.
