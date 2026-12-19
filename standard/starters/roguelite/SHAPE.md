# Reshape Foxfire Shrine

Let the player try a run first. Ask which part they want to make their own. Keep the edits small enough that they can see what changed after reloading. The paths below start in [theme.json](theme.json). Array indices start at zero. Keep `format` set to `pof.starter-theme/1`.

## Hero

| Wish | What to edit |
| --- | --- |
| “Make me Mochi.” | Set `names.hero` to `"Mochi"`. The HUD and the victory line use the new name. |
| “I want to play as a little sun spirit.” | Set `hero.sprite` to `"cub"`, `hero.size` to `86` and `palette.fire` to `"#ffbf43"`. Try `"lantern"`, `"brute"` or `"imp"` too. `"fox"` has extra running and sword poses. The others use one illustration with motion and hit effects. |
| “Give my fox a longer lunge.” | Raise `hero.dashLength` from 195 to 240. `hero.dashCooldown` is the wait in seconds. `hero.dashDamage` applies once per crossed foe. |
| “I want a faster, lighter weapon.” | Set `hero.fireInterval` to 0.3 seconds and `hero.damage` to 9. `hero.boltSpeed` controls how fast shots travel. Rename the attack with `names.attack`. |
| “Let me outrun the imps.” | Increase `hero.speed`. Speeds are in arena units per second on a 1280 × 720 field. The upright phone view uses the same distances. |

## Goal

| Wish | What to edit |
| --- | --- |
| “Make this a rescue mission.” | Rewrite `names.goal`, `names.win` and `names.ending`. Use `{rooms}` in the goal and `{hero}`, `{guardian}` in the ending. `names.loss` sets the defeat heading. Defeating the guardian still ends the run. |
| “Change the boss and its lair.” | Set `names.guardian`, `enemies.shogun.name` (short role above the health bar), `finale.name` and `finale.art`. The last blessing screen previews the destination. |
| “Start in winter.” | Change `rooms[0].name` and `rooms[0].art` to match Winter Bell. Swap its painting and title with the third room to keep the attack lessons in order. Move whole room objects to change the order of the fights too. |
| “Make it a quick two-room duel.” | Remove one element from `rooms`. Room numbers, clear counts, choices and the transition to `finale` follow its length. Keep one to three rooms for the original nine-card draft and timing. |
| “Rename the whole game.” | Change `names.game` for the page and pause screen. Match `title` in `game.poof.json` for the player and the fallback title in `index.html`. Leave the manifest ID to Poof. |

## Look

| Wish | What to edit |
| --- | --- |
| “Try a moonlit version.” | Set `variant` to `"moon"`, `"dream"` or `"default"`. Each element of `variants` has a unique `id`, a descriptive `label` and a partial `palette`. The selected colors override the base palette. |
| “Make the magic pink and the warnings amber.” | With `variant` at `"default"`, change `palette.fire` to `"#ff64ef"` and `palette.danger` to `"#ff9838"`. Keep them easy to distinguish on all four floors. Use six-digit hex throughout. |
| “Give the whole place a blue cast.” | Try `palette.arenaTint` at `"#b6ceff"`. `palette.heroTint` tints the hero and portrait. White keeps the original pigments. These tints multiply the painted colors. |
| “Change the lettering and highlights.” | Use `palette.paper` for text, `accent` for gold labels, `ink` for outlines, `background` for the surround and `heal` for healing effects. The type and layout are in `game.css`, `panels.css` and `portrait.css`. |
| “Use another courtyard.” | Pick `maple`, `bamboo`, `snow` or `eclipse` in any `rooms[i].art` or `finale.art`. Keep the matching `art/<id>.webp` and `art/<id>-tall.webp` pair for both orientations. |

## Difficulty

| Wish | What to edit |
| --- | --- |
| “I keep getting hit.” | Try `hero.hearts` at 8 and `hero.invulnerableSeconds` at 1.5. More time to react comes from `tuning.warningTime` at 1.25 or `tuning.projectileSpeed` at 210. |
| “Fewer enemies, tougher hits.” | Remove entries from `rooms[i].waves[j]` and increase `hero.damage`. Keep each wave nonempty with 1–8 entries from `imp`, `lantern`, `brute`. Reserve `shogun` for the finale. |
| “Make only the oni tougher.” | Raise `enemies.brute.hp`. Each enemy also has `name`, `size`, `speed` and `warning` in seconds. Size affects reach and hit detection. `tuning.enemyHealth` and `tuning.enemySpeed` multiply health and walking speed globally. |
| “Make healing scarce.” | Raise `tuning.heartEvery` for more kills between drops or set it to 0 to disable drops. Set `tuning.restorePerRoom` to 0 to remove the free heal. Use whole hearts. |
| “Let the boss get angry sooner.” | Raise `tuning.enrageAt` from 0.54 to 0.65. This is the fraction of health remaining. `tuning.fireWall` switches the wall attack to a ring when false. |
| “Play quietly with less shake.” | Set `tuning.sound` to false and `tuning.shake` to 0. The speaker button still works. |

## Twist

| Wish | What to edit |
| --- | --- |
| “Make returning fire my main weapon.” | Keep `twist.reflect` true. Increase `twist.reflectRadius` to 112 and `twist.reflectDamage` to 48. `twist.slowSeconds` controls the brief slowdown. `twist.hint` teaches it on entry and pause. |
| “Just dodge.” | Set `twist.reflect` to false. Dashes still cut and protect you. The wall has three gaps, and the on-screen hint switches to “Find a gap!” Update the two reflection tips in [README.md](README.md) to match. |
| “Give me a stronger companion.” | Lower `blessings.cub.interval` to 0.6. Rename the cub in `blessings.cub.name` and edit its `text`. Each blessing's numbers also drive its matching `{field}` placeholders on the card. |
| “Change the upgrades.” | Try `blessings.fan.percent` at 60, `blessings.bolt.every` at 2 or `blessings.peach.hearts` at 3. Keep intervals positive, hit counts whole and positive, and `blessings.wind.percent` below 100. `names.upgrade` and `names.dash` rename the prompt and action. |

## Changes that need code

- A new win condition belongs in `Run.tick` and `Run.finishRoom` in [run.ts](run.ts). Match the goal, result panel and room tally in [hud.ts](hud.ts).
- New attacks belong in [foes.ts](foes.ts). Add the matching warning in [world.ts](world.ts) and keep the committed target fixed. Put the attack ID in `Attack` in [rules.ts](rules.ts).
- To change which cards appear together, edit `groups` and `offers` in [rules.ts](rules.ts). A new power needs an entry in `blessings`, a matching icon, a group, and an effect in `stats` or [run.ts](run.ts). Keep the cards distinct and leave a choice after every room.
- Input lives in [controls.ts](controls.ts). Update the on-screen hints in `Hud.controls` and the [controls table](README.md) together. The game loop in [main.ts](main.ts) steps the run 60 times a second.
- For a new silhouette, use an existing sprite ID first. A custom hero needs a transparent WebP in `art/` and its file stem in `hero.sprite`. Keep all pictures together below 1.5 MB. No title or label is painted into them.

After an edit, reload and inspect `window.__game.state()` in the game frame. Check one pick and the guardian with both a wide and a tall window. The stock balance tests in [test/run.test.mjs](test/run.test.mjs) assume the original three-room draft and difficulty.

To check pacing after changing the numbers, run `node test/balance.mjs` from the starter folder with Node 24 or newer. It tries each sequence of card positions ten times, walking or dashing with three movement patterns. Look for outliers in the average winning times. A path like `1 → 3 → 2` means left, right, then middle. The three roles always occupy the same slots. The actual blessings vary.
