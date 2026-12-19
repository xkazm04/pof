# Shape Call Me Sunday

Start in [theme.json](theme.json). Save and reload the player to start a new Monday. Keep `format` equal to `pof.starter-theme/1`. All artwork is local. None of the names, dialogue, scores or button labels are part of the pictures.

## Pick the change

| Theme | What the player wants | Edit |
| --- | --- | --- |
| Hero | Play as Jo | Set `names.hero` to `Jo`. The hero speaks on the call and appears in the diary and replies. |
| Hero | Work as a rooftop DJ | Change `hero.role` to `The new DJ at {cafe}` and `hero.opening` to `Your first set at {cafe} just ended. Who walks you home?` |
| Hero | Rename either love interest | Use `names.music` for the singer and `names.photo` for the photographer. Keep the keys stable. Try short names of up to eight letters and check phone widths. |
| Goal | Meet at a different place | Edit `names.cafe`. It fills every `{cafe}` reference, including the opening and diary. The illustrated meeting place is an outdoor terrace. |
| Goal | Ask someone to watch the sunrise | Set `goal.date` to `the sunrise` and rewrite `goal.question` to fit, e.g. `The café opens before dawn. Who gets a call for {date}?` The phrase also appears on Saturday and in the invitation. For daylight use a different picture as described below. |
| Goal | Change what qualifies as a date | Change `tuning.hearts` and keep `{hearts}` in `goal.hint`. To require a particular choice as well, edit the first route inside `call()` in [story.ts](story.ts). Keep the friendship route last. |
| Look | Give the game a new title | Edit `names.game` for the in-game title and browser tab. Use `title` in [game.poof.json](game.poof.json) for the player strip. Poof assigns the copy its own manifest ID. |
| Look | Make the choices peach and blue | Change `palette.music` and `palette.photo`. These also tint the names, hearts and feedback. |
| Look | Change the frame and lettering | Use `palette.paper` for light surfaces, `ink` for type and outlines, `background` for meters, `accent` for progress, and `star` for the group choice and completed meters. Use six-digit hex colors. Keep ink and background dark. |
| Look | Start in lilac or add a skin | Set `variant` to `lilac`. Entries of `variants` have a unique `id`, a menu `label` and optional `palette` overrides. The `sunset` entry inherits all base colors. The menu cycles in array order. |
| Difficulty | Make romance easier | Try `tuning.hearts: 4`, or start with `tuning.startingHearts: 2` and leave the target at five. |
| Difficulty | Make attention to detail matter more | Try `tuning.hearts: 6`. A Friday gift for the first walking partner can earn `tuning.memoryBonus` hearts in total. A correct gift for the other person earns one. |
| Difficulty | Take more time to read the call | `tuning.answerMs` is the delay in milliseconds. Try `6000` for six seconds or `0` to wait for Listen or Space. Even short positive delays answer automatically. Decisions never time out. |
| Twist | Let Monday affect only the early conversations and score | Set `twist.fridayEncore` to `false`. Each correct Friday answer will then earn one heart. |
| Twist | Change the rain check | `tuning.rainBonus` is added to the usual one heart for meeting Thursday’s companion again on Saturday. Use zero to remove this bonus. |
| Twist | Make Sunday a choice between just two calls | Set `twist.groupCall` to `false`. The third button and the fifth souvenir disappear together. |
| Twist | Make the secret invitation easier to uncover | Set `tuning.groupHearts` to `3`. Both meters must reach this many hearts. |

## Keep the week playable

Use whole numbers. Four to six hearts with one starting heart is a useful range for the default bonuses. Keep the starting value below the target, and the group requirement at or below it. A higher group requirement hides that route entirely. The default group threshold of four requires a split week. Five each is possible with both bonuses. If you remove bonuses or reduce starting hearts, check that a split week is still possible.

The `words()` helper in `story.ts` substitutes `{hero}`, `{music}`, `{photo}`, `{game}`, `{cafe}`, `{date}` and tuning keys once. Write names and the date as plain text. Keep a choice under about 25 characters and a scene under about 120 for the smallest screens. For longer translated names and other scripts, test the fallback font and widths in [sizes.css](sizes.css).

## When a change needs code

- **Rewrite a conversation** in `buildWeek()` in `story.ts`. Use the day comments and search for the line. Monday starts at `scene(1)`. The other days start at 10, 20, 30, 40, 50 or 53, and 60. Each `pick` has an ID, a visible label, a destination number and optional writes. A `reply` returns to the next day on a press. Keep the Tuesday and Wednesday clues consistent with the two Friday questions. The diary reuses the actual lines.
- **Move a scene** by changing its location key. Use `rooftop`, `records`, `crossing`, `shelter`, `pier` or `night`. See [ART.md](ART.md) for all pictures. Rain follows the shelter. The Sunday photos are independent of their backdrop.
- **Change the portraits** by replacing the matching WebPs in `art/`. Each role has a base, `-joy`, `-shy` and `-date` image. The group appears in `friends.webp`. To change costumes without drawing, try a CSS filter on `.actor.music` or `.actor.photo` in [style.css](style.css). A filter tints the whole portrait including skin.
- **Add a new ending** by assigning a fresh screen number, an ending kind and a `keepsake` in `story.ts`. Link it from a choice or conditional route. The diary counts endings from the graph. Keep existing numbers to preserve discoveries. Adjust the outcome checks in [verify.ts](verify.ts) when you change the rules.
- **Adjust input or effects** in [main.ts](main.ts), [stage.ts](stage.ts) and [motion.css](motion.css). The scores and routes belong in the story, so a change works with every input method.

Run the checks in [NOTES.md](NOTES.md) after changing thresholds or branches. Replay an easy date and a friendship ending. A short playtest on a phone is particularly useful after renaming someone.
