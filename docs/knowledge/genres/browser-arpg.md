# Diablo-like browser action RPG - field playbook
> Mined 2026-12-17 from 11 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

Caveat: the query "diablo/arpg" returns many non-games (trainers, ports, forks). Only 4 of 11 are coherent playable ARPG-ish games, so most patterns below rest on 2-4 repos and are marked single where so.

## Sample
| repo | stack | verdict | what it is |
|---|---|---|---|
| guzu13/arpg-play | single 8.5k-line index.html (1.1 MB) + three.js-style gltf loader, JSON gear models | solid | Korean 3D browser ARPG: floors, quests, 10 equip slots, 5 rarity tiers incl. legendary/set, co-op/chat hooks |
| dobotibi/diablow | vanilla JS ES modules, canvas 2D, PWA manifest, 360x640 portrait | solid | mobile-portrait wave-survival "Diablo" parody: 5 chapters, elites, final boss, upgrade cards |
| zeon1214-cyber/meltryllis-arpg | three.js 0.160 via importmap, plain JS modules, no build | solid | 3D third-person ARPG: floors, mid-bosses, 4 skills + ultimate, talent picks, localStorage save |
| ArkansasIo/Arpg-test- | TypeScript + vite + vitest, node server (loot/season/authority) | solid (but a Dragon Warrior clone grown huge) | JRPG with an optional real-time "ACTION battle" mode, loot tables, server-authoritative drops |
| ArkansasIo/Test-arpg-gbquest---2 | same codebase, earlier snapshot | partial | duplicate of the above (docs + assets dominate) |
| Cryuis/diablo_project | Python pygame-ce, isometric tiles | partial | click-to-move iso farm/settlement, practice dummy, HUD globes, world editor, unit tests; no real loot/enemies |
| CarltonHeywood90/arpg_game | Python pygame, venv committed | partial | tiny arena: 4-way sprite player + enemy, sword swing; ~19 KB of source |
| MauricioUri06/Crashdown-Emergency | GameMaker (.yyp) | partial | top-down sci-fi survival with puzzles; not an ARPG |
| dxmxlxtxxn/damnationx-nx | C++ DevilutionX fork, Switch port | hollow for our purposes | port of an existing engine; requires user-supplied DIABDAT.MPQ, no new design |
| MPhantasmagoria/diablo-immortal-trainer | HTML landing page + download | hollow / unsafe | "trainer" marketing page (see Safety) |
| uh616/limbo | Rust/Tauri README | hollow / unsafe | Diablo IV macro/OCR automation tool, README only |

## Design patterns that recur
- Level-gated skill unlocks plus a choose-1-of-N upgrade card on level-up, each card with a `max` rank and optional prerequisite. Keeps runs short and builds legible. (dobotibi/diablow:js/game.js `UPS`, `SKILL_LV=[2,4,7,10]`; zeon1214-cyber/meltryllis-arpg:main.js `TALENT_POOL` with `maxRank`, `requires`, gold "skill unlock" cards)
- Floor/chapter loop with a scaling table: each chapter multiplies enemy HP and damage, ends in an elite/boss. (diablow `HP_MUL=[1,1.4,1.9,2.5,3.2]`, `DM_MUL`; meltryllis `advanceToNextFloor`, mid-boss then exit portal, themed floors)
- Telegraphed enemy attacks: every enemy has a wind-up timer (`tele`) then a resolved hit; the player's counterplay is leaving the area. Boss gets phases (rage under 40% HP, summon timer, cone scream). (dobotibi/diablow:js/entities.js `AI`, `bossAI`; ArkansasIo/Arpg-test-:src/app/dw/systems/actionCombat.ts `WINDUP=0.65`, `STRIKE_RADIUS`)
- Hit-feedback stack is treated as core, not polish: i-frames after damage, screen shake, hit-flash white overlay, floating damage numbers, particles, SFX per event. (diablow `hurtHero`: invul 0.75 s, shake, red flash, pop text; entities.js `whiteOf` flash sprite)
- Perfect-dodge / counter windows reward timing over stat checking (bullet-time after a dash-timed dodge, counter-attack on guard). (meltryllis-arpg:main.js `takePlayerDamage`, `perfectDodge`, `bulletTimeTimer`)
- Rarity ladder with a depth-scaled rare-drop chance and guaranteed minimum rarity from elites/quests/bosses. (guzu13/arpg-play:index.html `makeItem(ilvl, minR, slot, forceR)`; ArkansasIo/Arpg-test-:server/loot.cjs `rollRarity` with bonus exponent)
- Quests and events feed the loot loop (named gear rewards, hidden treasure with first-time legendary chance, ambush events). (guzu13 `sqGear`, hidden-treasure block with `first && Math.random()<.35`)
- Mobile-first framing appears often: portrait canvas, safe-area insets, touch skill-bar. (diablow:js/env.js `W:360,H:640`, `safe`; guzu13 `#skg` touch-drag skill grid)

## Software architecture patterns
- Zero-build static play: plain ES modules or one HTML file, deployable to GitHub Pages; three.js loaded via importmap CDN. Fast to ship, trivial to host. (diablow:index.html + js/*.js; meltryllis:index.html importmap; guzu13 README Pages link)
- Module split by concern (env/helpers, assets, entities+AI, game loop, hud, audio, fx, input, title, death) with each file under ~900 lines is the only layout that stayed readable. The monolith alternatives hit 8.5k lines in one HTML and 140k+ chars in one `main.js`. (diablow:js/* line counts; guzu13:index.html; Cryuis/diablo_project:main.py 141 KB; meltryllis:main.js 141 KB, player_melt.js 161 KB)
- Content-as-data tables at top of module (enemy types `ETYPES`, upgrades `UPS`, chapters `CHAPTERS`, talents `TALENT_POOL`) with a pure `stats(level, upgrades)` recompute function instead of incremental stat mutation. Avoids stale-buff bugs. (diablow:js/game.js `stats()`; meltryllis `getComputedStats()` from talent ranks)
- Mature variant: JSON loot tables + separate gear JSON, same roller on client and server, secure RNG on server, server authority tests. (ArkansasIo/Arpg-test-:server/loot.cjs, authority.test.cjs, loot.test.cjs; docs/LOOT_TABLES.md referenced in the header)
- Simulation separated from damage rules: the real-time arena only emits events; the existing battle layer turns them into damage so every mode pays out identically. (ArkansasIo/Arpg-test-:src/app/dw/systems/actionCombat.ts header, ActionBattle.ts `ActionHooks`)
- Save = one JSON blob in localStorage under a versioned key; load defends with try/catch and field defaults; `migrate()` exists in the larger one. Roguelite variant saves only meta (levels/upgrades) and clears on win. (meltryllis:main.js `SAVE_STORAGE_KEY='..._v29'`, `loadGameProgress`; guzu13:index.html `saveGame/loadSave/migrate`; diablow:js/game.js `store.set('save')`)
- Testing is rare: only the TypeScript one has specs (42 `.spec.ts` plus server `node --test` suites) and the pygame one has 9 unittest files that build the game object with mocks (`GridGame.__new__`). The three web games that are actually fun have none. (ArkansasIo/Arpg-test-:package.json `test`, src/app/dw/systems/*.spec.ts; Cryuis/diablo_project:tests/test_dummy_combat.py)
- Pure-sprite loading helper that normalizes every animation frame to one scale derived from the idle frame, so attack/cast frames do not change character size. (diablow:js/entities.js `charSprite`)

## Systems and numbers worth copying
- Short-run hero curve: `xpNeed(L)=25+20L`; max HP `100+6(L-1)+25*hpUpgrades`; damage 14 base with +3.5% per level and +20% per damage upgrade (max 6); crit 12% +8% per rank; attack interval 0.33 s; move 380 px/s; i-frames 0.75 s. (dobotibi/diablow:js/game.js `xpNeed`, `stats`, `hurtHero`)
- Enemy roster as four distinct roles, not stat variants: fast suicide bomber (hp30, speed 260, 8 dmg), tank melee (hp110, speed 100, 15 dmg, slam on elite), kiting cone shooter (hp40, keeps 170-240 range), lobber with area projectiles. Elite = HP x14, size x1.8-1.9, dmg x1.6. Boss 1600 HP. (diablow:js/entities.js `ETYPES`, `AI`, `makeEnemy`)
- Wave size formula `9 + 3*chapter + 3*wave`, weighted spawn pool that unlocks types as chapter/wave progress. (diablow:js/game.js `waveList`)
- Rarity roll: five tiers (normal, magic, rare, legendary, set). Legendary chance about `(0.4% + 0.05%*floor)` scaled by difficulty, capped at 2%, tripled when the source guarantees at least rare. Slot weights favor weapon/armor/helm. Legendary weapons carry a special effect; legendary armor a stat bundle. (guzu13/arpg-play:index.html `makeItem`)
- Server-side rarity: weight array with a bonus exponent `w_i * (1 + bonus*0.6)^(i-1)`; gold `flat + level^2 * k`; gear tier within one below content tier; legendaries explicitly never from tables. (ArkansasIo/Arpg-test-:server/loot.cjs)
- Per-floor level-up: attack multiplier +0.24, max HP +250, full heal, +50 ultimate gauge; stat derivation from talent ranks (cooldown 0.85^rank, damage-taken 0.90^rank, crit 12%+15%/rank, crit dmg 1.65+0.35/rank). (zeon1214-cyber/meltryllis-arpg:main.js `advanceToNextFloor`, `getComputedStats`)
- Action-mode constants that felt coherent in a 16x9 tile arena: hero speed 5 tiles/s, attack cooldown 0.45 s with ~113 degree arc, dodge 0.22 s at 15 tiles/s with 1.1 s cooldown, enemy wind-up 0.65 s, potion cooldown 4 s. (ArkansasIo/Arpg-test-:src/app/dw/systems/actionCombat.ts)
- Floor progression gating by kill count and exploration: 3 kills per shard, 24 units walked before enemies unlock, mid-boss before exit. (meltryllis:main.js `initFloorStageState`)

## Pitfalls seen
- Scope inflation by documentation: 66 acts, 1,272 side quests, levels 1-720, 90 bosses described in a changelog while the combat core is a JRPG with a bolted-on action mode. Numbers in docs are not evidence of playable content. Verify by running. (ArkansasIo/Arpg-test-:CHANGELOG.md, README.md; Test-arpg-gbquest---2 is a duplicate checkout)
- Not an ARPG at all despite the label: farm/crop sim, sci-fi puzzle survival, Dragon Warrior clone. Cryuis's last 20+ changelog entries are crops and house interiors, with combat limited to a practice dummy dealing flat 10 damage. (Cryuis/diablo_project:README.md, CHANGELOG.md 0.1.63-0.1.64)
- Giant single files and committed junk: venv/, `__pycache__`, editor `.history/` snapshots, stackdump. Agents lose structure and repos balloon. (CarltonHeywood90/arpg_game:venv/; Cryuis/diablo_project:.history/)
- Silent failure on save and audio: empty `catch (e) {}` around localStorage means a corrupt or full store resets progress without telling the player. (zeon1214-cyber/meltryllis-arpg:main.js `saveGameProgress`; diablow:js/env.js `store`)
- Mixed-language, hand-tuned magic numbers inside long conditionals with no balance table or simulator; one-off feature flags in comments (e.g. "legendary rate cut to a third on 2026-12-15") show tuning by edit rather than by measurement. (guzu13:index.html `makeItem` comment)
- Locale-locked player-facing text (Korean, Traditional Chinese, Hungarian) hard-coded in logic, so no i18n path. (guzu13:index.html; meltryllis:main.js; diablow:js/game.js `CIG_CARD`)
- Third-party IP bleed: Fate characters and voice lines, a real-world brand-parody cast, Diablo names and fonts. Redistribution risk is on the user. (zeon1214-cyber/meltryllis-arpg:assets/voice, index.html title; dobotibi/diablow:assets/fonts/LICENSE.txt exists but characters are real-person parody)
- Safety: two repos are game-automation tools for live Blizzard games (macro rotation, OCR auto-roller, "trainer" with a download link and 222 stars in 7 days). Treat as not evidence, do not run. (uh616/limbo:README.md; MPhantasmagoria/diablo-immortal-trainer:README.md, index.html)

## What Poof should do for this genre
- Start from a combat-feel checklist before content: telegraph wind-up, i-frames, hit-flash, shake, damage numbers, one dodge with cooldown. Validate each exists in the loop before adding items or quests.
- Generate enemy roles (rusher, tank, kiter, lobber, summoner boss) as data with distinct movement rules; reject rosters that differ only by HP and damage.
- Make all tuning data-driven: one stats function from (level, picks), one rarity weight table, one enemy table, one chapter multiplier table. Ship a headless balance simulator that checks time-to-kill and time-to-die per chapter.
- Gate loot with rules, not vibes: enforce the rarity ladder, depth-scaled legendary rate, "minimum rarity from boss/quest", and a bag-full overflow path (drop on ground). Assert in tests that legendary never comes from plain trash tables.
- Split code by concern with a line cap per module; refuse a single-file monolith. Use a versioned save key, a `migrate()` and a visible failure message on save/load error.
- Always run the game (headless browser smoke: load, move, kill, level-up, save, reload) and read a frame before declaring done; docs-only scope claims must be backed by counted data entries.
- Detect genre mismatch early: if the artifact lacks combat, loot and progression loops, flag as off-genre rather than padding.
- For web delivery prefer zero-build ES modules, portrait/touch support, and pinned CDN versions (three@0.160 style) with local fallback.

## Registry leads
- When an AI builds a content-heavy game, require a count of authored data entries (enemies, items, quests) reconciled against the README claims, because docs inflated to 1,272 quests over a thin combat core. (confidence: medium)
- When tuning drop rarity, expose one weight table plus a depth/difficulty bonus and test the empirical distribution, because hand-edited inline chances (2026-12-15 "cut to a third") drift without measurement. (confidence: low)
- When a request names a famous game, screen results for trainers, bots, and ports before treating them as design references, because 3 of 11 mined repos were automation tools or engine forks with no reusable design. (confidence: high)
