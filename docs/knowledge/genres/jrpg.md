# jRPG - field playbook
> Mined 2026-12-17 from 10 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

Only 4 of the 10 repos are original games, and 1 more is a built game with no source. The other 5 are fan tools, mods, translations or a
recomp that merely carry a Final Fantasy name. The genre signal below therefore comes from ashgate, fallember and
godot4-jrpg-tutorial, with project-echo-web read only at the README/file-list level.

## Sample
| repo | stack | verdict | what it is |
|---|---|---|---|
| kevintngo/ashgate | TypeScript, Vite, three.js, Blender/fal asset tools | solid | One-level turn-based RPG with a timing ring, parry ring, turn-line forecast, boss with phases; pure deterministic sim plus headless balance tools |
| ceddikers/fallember | plain JS (201 files in js/), canvas 1280x720 | solid | 16-bit-style browser JRPG with press-timing combat, party bonds, boons, 3 areas, secret bosses; 161 playtest notes folded into a changelog |
| seancheng33/godot4-jrpg-tutorial | Godot 4.2.2 GDScript, JSON data tables | solid (small scope) | Tutorial-companion JRPG: village, cave, 2-member party, auto-battle, shops, quests, 9 save slots + autosave |
| iqballmuhammad/project-echo-web | Godot 4.8 web export (wasm/pck only) | hollow for mining | Built HD-2D vertical slice, no source in repo; cannot be audited |
| matiadev/materia-ui | Svelte 5, pnpm, Playwright | solid (UI kit, not a game) | 45-component FF7-menu-style UI library: Window, Command, themes, menu SFX |
| sinzero311/exvius-eternal | Python/shell mod scripts, 10k files | partial (mod) | Fan content pack and APK mod layered on another project's offline gacha-RPG clone; Vision Packs as zips |
| NoName4U/DS-XIV | C, Android + desktop | hollow for genre | Dual-screen companion app for FFXIV streaming, not a game |
| sordopudderp1987/final-fantasy-xiv-ravelight-meter | README + docs | hollow | DPS meter listing, no code seen |
| neoru-droid/final-fantasy-resonance-ru | translation files | hollow | Russian localisation patch for a commercial game |
| recomp-nx/fnxf_xiii-2 | C++ | hollow for genre | Static recompilation port of a commercial game (no game files) |

## Design patterns that recur
- Timing input layered on turn-based commands: both original web games make the player press on a ring or window during attack AND defense. Ashgate grades each tap miss/clean/perfect (x1, x1.2, x1.5 damage; parry x1, x0.6, x0.25) (kevintngo/ashgate:src/data/defs.ts). Fallember judges clean/good/late windows in seconds (strict 0.05 clean to assist 0.10 clean / 0.28 good) and a clean press always beats a good one (ceddikers/fallember:js/engine.js). Why it works: it turns the passive wait of classic turn-based into an active loop while keeping party-command depth.
- Difficulty as a window multiplier, not a stat change: both games ship an Assist mode that widens the "in time" band but leaves the perfect band alone, so rewards are not cheapened (ceddikers/fallember:js/engine.js; kevintngo/ashgate:src/data/defs.ts TIMING `assistNote`, `setAssist` in docs/BATTLE.md).
- Weakness plus break meter: ashgate gives every foe an element weakness (x1.5) and a poise gauge; a break loses the foe's action and adds x1.5 damage (kevintngo/ashgate:src/data/defs.ts RULES weakMult, brokenMult). The tutorial game uses weakness multipliers in monster data (seancheng33/godot4-jrpg-tutorial:data/monsters.json). Fallember has stagger/daze tuned as "~1 turn in 5 for normals, ~1 in 6 elites, ~1.5 per boss fight" (ceddikers/fallember:js/engine.js STAG_TAKE).
- Telegraphed enemy intent and a turn-line forecast: foes announce wind-ups; the UI previews how the command under the cursor shifts the turn order (Guard brings her sooner, heavy arts later) (kevintngo/ashgate:docs/BATTLE.md, src/sim/turnline.ts). Why: gives the player information to plan, which an ATB-less game needs.
- Resource that rewards both offense and good defense: Ashgate Flow (5 pips, built by Strike/Guard, spent on Arts) plus Surge (built by being hurt and by clean timing, unlocks ultimate) (kevintngo/ashgate:src/data/defs.ts GAUGES). Fallember's perfect blocks build Heat and earn ripostes (ceddikers/fallember:js/engine.js).
- Every enemy must own a rule: fallember formalised "five questions" per foe (hook, shapes, question, life, company) as a pre-ship checklist and forbids reusing mechanics between foes (ceddikers/fallember:docs/enemy-checklist.md, docs/plan/00-design-philosophy.md). Boss = one big mid-fight set piece plus a modest first ultimate.
- Mixed-side initiative by speed with ties to the player: the tutorial game sorts allies and monsters into one queue per round (seancheng33/godot4-jrpg-tutorial:scripts/battle/battle_scene.gd _start_turn). Ashgate uses delay = 100/spd with per-command weight so cheap actions return sooner (kevintngo/ashgate:src/sim/turnline.ts).
- Classic overworld loop kept small: village hub, NPC dialogue with quest flags, shops, inn that heals and sets respawn, one dungeon with a boss that guards the quest item (seancheng33/godot4-jrpg-tutorial:README.md). Monsters respawn on a 60 s timer and encounters are visible, not random.

## Software architecture patterns
- Pure deterministic battle core, presentation separate: ashgate's sim takes (state, input) and returns (state, events); no DOM, no clock, state is plain JSON; the screen only plays the event list (kevintngo/ashgate:docs/BATTLE.md, src/sim/battle.ts). Fallember likewise has a timing engine with no drawing, fixed 1/60 s steps, judged by event timestamp not frame (ceddikers/fallember:js/engine.js header). This is what made headless balance and bot play possible in both.
- Seeded RNG with restorable state (mulberry32, one uint32) in both TS and JS games; "same seed + same inputs = same event log" is a test (kevintngo/ashgate:src/core/rng.ts, tools/sim/test.ts; ceddikers/fallember:js/core.js makeRng). Cosmetic randomness uses a separate hash so visuals cannot change fights (ceddikers/fallember:js/core.js hash2).
- Content as data: all battle data (elements, arts, foes, moves, boss phases, encounters, hints) in one typed defs file (kevintngo/ashgate:src/data/defs.ts); Godot game uses 8 JSON tables (monsters, skills, items, shop, quests, companions, dialogues, statuses) (seancheng33/godot4-jrpg-tutorial:data/).
- Mode machine for the shell (boot -> title -> field <-> battle) with a modal stack, a GameContext object, and a single battle hand-off call (kevintngo/ashgate:docs/ENGINE.md).
- Save: versioned JSON; tutorial game rejects old versions rather than migrating (SAVE_VERSION 3, MIN_VERSION 3), 9 manual slots + auto slot, stores player/inventory/quests/flags/party/equipment (seancheng33/godot4-jrpg-tutorial:scripts/autoload/save_system.gd). Ashgate commits the save after every battle, chest, scene and on pagehide/visibilitychange (kevintngo/ashgate:docs/ENGINE.md).
- Test and balance tooling checked into the repo: unit tests for determinism, JSON round-trip mid-battle, no state mutation by calls, ambush, turn line (kevintngo/ashgate:tools/sim/test.ts); reference bot players (striker/sensible/skilled) feed a headless balance report and a boss tuning sweep (tools/sim/balance.ts, tune.ts, src/sim/bot.ts). Fallember runs whole-area autoplay at a given skill level and logs per-fight stats (ceddikers/fallember:tools/autorun.js, tools/area1bal.js).
- Browser end-to-end walk: ashgate scripts the full game title-to-ending in a real browser with screenshot rig on a phone viewport (kevintngo/ashgate:README.md, tools/flow.mjs).
- Dev handles: `?stage=`, `?battle=<encounter>`, `?nointro`, `window.__game` state hook, debug overlay for fast iteration (kevintngo/ashgate:docs/ENGINE.md).
- Written contracts when several agents build in parallel: ENGINE/BATTLE/BATTLE_SCREEN/PIPELINE docs, with a rule "if you change a contract, change the file and say so" (kevintngo/ashgate:docs/PIPELINE.md). Fallember keeps numbered plan docs, a changelog, and an open-verdicts list of what awaits the human (ceddikers/fallember:docs/plan/00-README.md, docs/open-verdicts.md).

## Systems and numbers worth copying
- Damage with defence that never reaches immunity: blow = (STR*s*K/(K+DEF) + MAG*m*K/(K+RES)) * DMG_K * timing * crit * element * broken * spread; DEF_K 100, spread +-6 percent; K scales with area multipliers so a point of defence keeps its worth (ceddikers/fallember:js/engine.js).
- Timing grade multipliers: miss 1 / clean 1.2 / perfect 1.5 for hero hits; parry 1 / 0.6 / 0.25 incoming; Guard halves damage and widens parry ring x1.6; tap windows 150 ms clean, 45 ms perfect (kevintngo/ashgate:src/data/defs.ts).
- Small level curve for a one-level game: XP thresholds 0/30/80/150/250 for levels 1-5, +18 HP and +2 STR per level, 15 percent heal on level-up (kevintngo/ashgate:src/data/defs.ts HERO.growth, RULES.levelUpHeal).
- Opening rolls (ambush) as data: none/hero/foes give each side a starting delay range, so surprise is just initiative (kevintngo/ashgate:src/data/defs.ts RULES.opening).
- Monster row template: hp, atk, def, speed, exp, gold, drop, drop_rate, weakness map, skills, mix_with (which monsters appear together). Example: slime 28 HP/8 atk, bat 22 HP/speed 18, skeleton 45 HP/def 8 (seancheng33/godot4-jrpg-tutorial:data/monsters.json). Group sizes random 4/6/8 for normal packs, 2/4 for elites.
- Auto-battle policy as small rules: basic attack when MP is short, heal the most injured ally, revive fallen first (seancheng33/godot4-jrpg-tutorial:scripts/battle/battle_scene.gd _auto_act, _auto_pick_skill). Also an accessibility feature.
- Unit gating on equipment slots: six slots, per-class wearable lists; skills bought into inventory then slotted to a fixed number of skill slots (seancheng33/godot4-jrpg-tutorial:README.md).
- Cap on simultaneous foes (maxFoes 3) keeps ring-timing fights readable on phones (kevintngo/ashgate:src/data/defs.ts RULES).

## Pitfalls seen
- Scope drift and sprawl: fallember reached v0.88 with 201 JS files, ~2,700-line engine, 62 numbered plans and an "anim62/anim63" per-enemy animation program; the visible work is dominated by animation polish while a changelog lists many items "waiting on a verdict" (ceddikers/fallember:docs/open-verdicts.md, docs/changelog.md). Without a content ceiling the agent keeps adding rather than finishing.
- Human taste becomes the bottleneck: multiple fallember notes are blocked on "yes or no" visual verdicts. Plan for a review queue, not unbounded agent iteration.
- Mismatch of scale: ashgate has a deep sim and VFX (vfx.ts 2,088 lines, stage.ts 1,811) but "one level, one hero, three foes and a boss"; content depth is thin versus engineering depth (kevintngo/ashgate:README.md).
- Stubs by design: ashgate's battle screen began as a stub for another builder to replace (src/battle/index.ts), so multi-agent builds need explicit hand-off contracts or the stub ships.
- Hidden state in a tutorial game: save code comments a bug where return_position was only written before battle and so players were saved at stale coordinates; fix reads the live player node (seancheng33/godot4-jrpg-tutorial:scripts/autoload/save_system.gd). Persist from the source of truth, not a cached copy.
- Single 1,800-line scene script holds the whole battle (UI, AI, animation, auto mode) in the tutorial repo, which makes it hard to test; damage calc is split out as a pure function for assertion only (seancheng33/godot4-jrpg-tutorial:scripts/battle/battle_scene.gd).
- Binary-only release repos are unauditable (wasm/pck only): cannot verify or iterate on them (iqballmuhammad/project-echo-web).
- IP-adjacent repos dominate the search: the "jRPG" tag mostly returns fan tools, translations, recomps and APK mods of commercial games (recomp-nx/fnxf_xiii-2, sinzero311/exvius-eternal). Not usable as design evidence and carry licence risk.
- Sim and game rules in different tools: ashgate's `interrupt: 'spent' | 'repick'` and similar toggles show unresolved design questions left as flags rather than decided.

## What Poof should do for this genre
- Generate the battle as a pure function (state, command, grades) -> (state, events) with a seeded RNG and plain-JSON state, and require a determinism test plus a JSON round-trip test before any presentation work.
- Ship a headless balance harness with at least three reference bots (button-masher, sensible, skilled) and fail the build if win rate or average turns fall outside a declared band for each encounter.
- Put every number (growth table, element table, foe moves, boss phases, encounter groups, grade multipliers) in one data file; reject hard-coded stats in scene or UI code.
- If the design uses timing input, always emit an Assist variant that widens the "in time" window but keeps the perfect window fixed, and validate both.
- Require every foe to declare a unique hook and a telegraph, and every boss a phase table; fail validation when two foes share an identical move set.
- Cap content ambition up front: declare the number of areas, party members, foes and bosses in the plan and have a validator compare against what exists, so animation/VFX polish cannot outgrow content.
- Persist saves as versioned JSON; save on every state-changing event and on page hide; add a test that saves in the field after a battle and reloads to the same coordinates.
- Include a scripted end-to-end walk (title -> fight -> reward -> save/load -> ending) as the done-gate, run at a phone viewport when targeting web.
- Keep a `docs/open-verdicts` style list for human taste decisions so the agent can proceed on defaults and surface them in batches.

## Registry leads
- When a game has combat with randomness, do keep the rule core pure and seeded and make "same seed and inputs give the same event log" an automated test, because it enables bot balancing, replay and save/load regression for free. Confidence: high.
- When adding accessibility to timing-based play, do widen only the pass window and leave the reward (perfect) window alone, because it keeps the skill ceiling and avoids a separate easy balance. Confidence: medium.
- When many agent sessions build one game over days, do keep a changelog with an explicit "awaiting verdict" list and a content-ceiling check, because otherwise polish work expands without bound and review stalls. Confidence: medium.
