# Reshaping Heatbreak

Let the player try one duel. Ask which mech they want to pilot, what winning should mean, what colors they like, how forgiving the fight should be and which trick should make it theirs. Pick the rows that fit their answers. Everything in the tables is a path in `theme.json`. Save valid JSON, reload the player and try the first volley again.

## Hero

| Wish | What to change |
| --- | --- |
| “Call me Nova and my rival Atlas.” | Set `names.hero` to `"Nova"` and `names.rival` to `"Atlas"`. The objective follows the rename. Short names read best. |
| “Make me a slower tank.” | Try `tuning.hull` 160, `tuning.speed` 250 and `tuning.jumpHeight` 195. Speed uses arena pixels per second. Keep jumps around 185–225 pixels to clear the guns. |
| “Let me fly like Wisp from the start.” | Set `variant` to `"wisp"`. Pick `"bulwark"` for self-repair or `"standard"` to use the base values. |
| “Give my friend a custom kit.” | Append an object like the one below to `variants`. Each entry has a unique `id`, a short `label` and optional overrides for `names`, `palette`, `tuning` and `twist`. Press V on the result screen to cycle kits. Overrides win over base edits. |

```json
{
  "id": "comet",
  "label": "Comet",
  "names": { "hero": "Comet" },
  "palette": { "accent": "#ffd359" },
  "tuning": { "hull": 100, "speed": 390 },
  "twist": { "doubleJump": true }
}
```

## Goal

| Wish | What to change |
| --- | --- |
| “I want to hold out for a minute.” | Set `goal.mode` to `"survive"`, `tuning.seconds` to 60 and `goal.objective` to `"Survive {seconds} seconds"`. For the standard kit try `tuning.damageTaken` 1.2 so the player must dodge or repair. Staying alive through the countdown or destroying the opponent wins. |
| “Make it a race to destroy the boss.” | Use `goal.mode` `"destroy"` and `goal.objective` `"Destroy {rival}"`. Running out of time loses. The objective accepts `{hero}`, `{rival}` and `{seconds}`. |
| “Rename the game and the endings.” | Change `names.game` for pause, results and the tall phone header. Edit `goal.victory` and `goal.defeat` for the banners. Set `title` in `game.poof.json` for the player strip after copying. Leave the starter id and format alone. |

## Look

Use six-digit `#RRGGBB` colors. Choose bright accents that read on dark panels.

| Wish | What to change |
| --- | --- |
| “Paint my suit gold.” | Change `palette.accent` to `"#ffd359"` for the trim, HUD and effects. Set `palette.armor` to `"#ffebc1"` for warm white plates. The runtime keeps the sprite shading. |
| “Make the enemy violet.” | Set `palette.rival` to `"#c65aff"` for both armor states, the helmet in both portraits, the opponent's gauge and weapon effects. |
| “Fight at dusk.” | Use `palette.skyTint` `"#a8a8ff"` and `palette.deckTint` `"#b6b6ff"`. These multiply the harbor colors. White restores the original art. `palette.background` fills the phone cabinet and outer margins. |
| “Change the warning and pickup colors.” | Edit `palette.heat` for the heat gauge and charged control, and `palette.repair` for the repair pack and healing effects. Keep them distinct from the opponent. |

## Difficulty

| Wish | What to change |
| --- | --- |
| “Give me more time to react.” | Lower `tuning.attackRate` from 1 to 0.85 and `tuning.damageTaken` to 0.8. For one attack, edit its `warning` and `cycle` in seconds or its `damage` inside `attacks`. |
| “I keep losing to the clock.” | Try `tuning.rivalHull` 2050 or `tuning.seconds` 110. Raise hull for a longer duel. |
| “Bring out phase two sooner.” | Raise `tuning.phaseAt` from 0.5 to 0.65. This is the fraction of enemy HP **remaining**. Sequence the two phases in `attacks.first` and `attacks.second`. Keep both arrays nonempty. Use `burst`, `missile`, `beam` and `crossfire` in any order. |
| “I can't escape the missiles.” | Reduce `tuning.missileRadius` from 88 to 65 arena pixels. The floor ring and the hit test share this value. |
| “Send more repair drones.” | Reduce `tuning.supplyEvery` from 19 to 14 seconds. `tuning.repair` is HP per kit. Set `tuning.supplyEvery` to 0 to turn drops off. |

## Twist

| Wish | What to change |
| --- | --- |
| “Give me a rapid cannon.” | Tune `tuning.shotInterval` in seconds, `tuning.shotDamage` per round and `tuning.magazine` in whole rounds. Try 0.2, 8 and 14. |
| “I overheat too easily.” | Lower `tuning.heatPerShot` to 8, increase passive `tuning.cooling` to 20 points per second or reduce `tuning.overheatSeconds`. `tuning.reloadSeconds` sets the cool reload time. |
| “Turn my special into a life drain.” | Set `names.special` to `"Siphon"`, `twist.lanceHeal` to 4 and `twist.lanceDamage` to 26. Each hot reload heals up to the hull cap. |
| “Reward firing the special early.” | Lower `twist.hotAt` to 60 and raise `twist.damagePerRound` to 5. Damage equals `twist.lanceDamage` plus this bonus per spare round. `twist.lanceRecovery` is the lockout in seconds. |
| “Reward expert dodges.” | Raise `tuning.dodgeBonusSeconds` to 0.8. `tuning.coreSeconds` is the normal opening and `tuning.coreMultiplier` scales hits on the open core. Openings end before the next attack. |
| “Let me jump twice.” | Set `twist.doubleJump` to `true`. Tap Jump again as the mech descends. |

**Check the heat math.** Divide `twist.hotAt` by `tuning.heatPerShot` and round up. That many shots should fit in the magazine with rounds to spare and leave heat below 100. The base kit reaches 70 after seven shots, leaving five rounds. Check each kit that overrides those numbers.

## When a wish needs code

- A new attack needs its name in `theme.ts` (`Attack`), its pattern in `theme.json`, timing and hits in `duel.ts` (`attack`, `direct`), a cue in `hud.ts` (`guidance`) and visuals in `arena.ts` or `effects.ts`.
- For a different victory condition, edit `Duel.step` and `end` in `duel.ts`, the result in `verdict.ts` and the objective in `theme.json`.
- To move a weapon, adjust `PORT` in `duel.ts` and the rig in `arena.ts`. For a new paint mask, see `paint` in `textures.ts`. The two plate layers and the background are separate from all labels.
- For control changes keep `playKeys` in `main.ts`, `makeRegions` and the keycaps in `hud.ts`, `pads` in `cabinet.ts` and the accessible description in `index.html` in sync.
- After changing the rules, test both a win and a loss. The repeatable checks in `duel.test.ts` include specific balance expectations for the original theme. Update those expectations when you intentionally change the balance.
