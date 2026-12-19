# Reshape Jackshot

Let the player try a run first. Ask which character they want to play, what they want to accomplish and what the game should feel like. Use the wishes below to make a small change, reload the player and let them try it.

## Start with the theme

Edit [theme.json](theme.json). Keep `format` at `pof.starter-theme/1`. The built-in `sunny` variant uses the base values. In [theme.ts](theme.ts), `readTheme` overlays any matching variant’s `palette`, `names`, `hero`, `tuning`, `goal` and `twist` fields one level deep. If an edit seems invisible, look for an override in the active variant. Use `#RRGGBB` colors, positive speeds, whole hearts and short labels.

| Wish | What to edit |
| --- | --- |
| **Hero** · “Call me Kit.” | Change `names.hero`. The portrait label updates. |
| “I’d like to be a fox.” | Set `hero.costume` to `fox` for the cowboy hat and tail, or `hare` for goggles and long ears. Both include running, diving, victory and loss poses. |
| “Give me a shotgun.” | Set `hero.weapon` to `scatter` for three pellets per volley at 70% of the `repeater`’s firing rate. Change `tuning.fireRate` (shots per second), `aimBonus` and `shotSpeed` to tune the gun. |
| “Make my character more nimble.” | Raise `tuning.speed` or `tuning.dashDistance`. Lower `tuning.dashCooldown` in seconds. |
| **Goal** · “Defend the town from a different villain.” | Change `names.boss`, `names.victory`, `names.defeat` and `goal.objective`. The objective accepts `{hero}`, `{waves}` and `{boss}`. Keep it to a short line. |
| “Let me win just by holding out.” | Set `goal.mode` to `survive`, `goal.bossSeconds` to 14 and `goal.objective` to “Survive {waves} waves and outlast {boss}”. Killing the boss still wins early. In `defeat` mode, running out of time loses. |
| “Make it a quick two-wave duel.” | Remove the last item in `waves`. Each entry has a length in `seconds` and a list of `packs`. The last wave always leads straight to the boss. |
| **Look** · “Rename the whole game.” | Change `names.game` for the logo, pause menu and document title. Match `title` in `game.poof.json` for the host strip. Keep the copy’s manifest ID so saves stay separate. |
| “Give me a night arena.” | Set `variant` to `dusk`. Or change `palette.sand` and `palette.showdown`, the daytime and boss-fight tints. White preserves the painting’s original colors. |
| “Make my scarf blue and the robots purple.” | Set `palette.scarf` to `#248bff` and `palette.armor` to `#b544ff`. [assets.ts](assets.ts) recolors red materials at load time, including the portrait. |
| “Change the HUD and shots.” | Change `palette.ink`, `cream`, `gold`, `accent` and `danger`. Accent marks player shots and charge. Danger marks enemy fire and warnings. Keep them distinct. `background` fills any outer margins. |
| **Difficulty** · “Give me more room for mistakes.” | Set `tuning.hearts` to 7, `enemySpeed` to 0.85 or `invincibleSeconds` to 2.2. Lower `carrotEvery` for more healing drops. |
| “More bees, fewer chargers.” | Edit `waves[i].packs`. Each string is one group. `c` is a claw, `s` is a stinger and `r` is a ram. “ccs” sends two claws and a stinger. Groups start at evenly spaced times. The next group appears even if the previous one survived. |
| “Make the boss tougher.” | Raise `tuning.bossArmor` and `bossCore` separately. Raise `tuning.enemyShotSpeed` for faster volleys. Set `enemies.claw`, `sting` or `ram` health, speed and points independently. Their displayed names live in `names`. |
| “Let me think about perks.” | Set `tuning.choiceSeconds` to 0 to wait for a choice. Each pair in `upgrades` follows a non-final wave. Keep two cards per pair. Set the card’s `id`, `label`, `detail` and `icon` together. |
| **Twist** · “Let dashing heal me.” | Set `twist.effect` to `heal`. A full charge repairs one heart or awards 500 points at full health. Use `ricochet` for the bouncing burst or `burst` for straight shots. Rename `names.super` and `names.dash` to match. |
| “Reward risky dodges.” | Raise `twist.parryPoints` to 500. The first shot you send back on each dash awards the bonus. Set `names.parry` to change the popup. |
| “Fill the meter faster and turn off parrying.” | Lower `twist.hitsToCharge`, set `twist.reflect` to false and tune `burstShots` and `burstDamage`. |
| “Try a ready-made remix.” | Set `variant` to `sheriff` for Pepper, a teal scarf and a spread weapon. Copy a row of `variants` with a fresh `id` and `label` to add a preset. |
| “Reduce shake or sound.” | Set `tuning.shake` or `tuning.volume` to 0. The viewer’s reduced-motion preference also disables screen shake. Use `tuning.seed` to try another reproducible sequence of spawns. |

## When a wish needs code

- [arena.ts](arena.ts) owns the rules. Edit `moveHero` for dodge behavior, `unleash` for charged effects, `fire` for guns and `finishRound` for the win condition. Perk IDs are `twin`, `heart`, `rapid` and `charge`. Their effects live in `fire`, `choose` and `damage`.
- [robots.ts](robots.ts) controls spawn gates and attack timing. Add a new attack to `planBoss` and `fire`, then give it a visible warning in [draw.ts](draw.ts). Keep the wind-up at least 18 simulation ticks.
- [assets.ts](assets.ts) maps art to sprite IDs. [ART.md](ART.md) lists the original image prompts and files. Swap WebPs only when a new silhouette is essential. The full art folder must stay under 1.5 MB. No lettering belongs in a sprite.
- [controls.ts](controls.ts) maps keys and pointer gestures. Update [index.html](index.html), [hud.ts](hud.ts) and [game.css](game.css) together for new buttons or copy. Synth sounds are in [audio.ts](audio.ts), hit effects in [effects.ts](effects.ts).

After editing, check the opening, both choices and the boss on a wide and narrow screen. Try a loss and retry as well. If you change the arena length, aim for a full run of 60–120 seconds.
