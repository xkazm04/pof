# Mech action combat shooter - field playbook
> Mined 2026-12-17 from 12 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

Signal is thin: the keyword "mech" matched mostly unrelated repos. Only 2 repos are real, coherent mech games; findings below are mostly
"recurs across 2" or "notable single instance" and are marked.

## Sample

| repo | stack | verdict | what it is |
|---|---|---|---|
| takJohn/overheat | Vite + vanilla JS, Canvas 2D | solid | 3-stage arcade side-scroller mech shooter, 3 playable mechs, mid-bosses + 2-stage final boss, node tests |
| HublotCheung/iron-veil | Phaser 3 + plain-JS sim modules, Aseprite/Blender-authored assets | solid | Side-view mech melee/shoot action: arena duel + 3-chapter rescue campaign, 5 chassis, i18n EN/zh |
| dominonotesexpert/jet-to-mecha-transform-pixel | Godot 4.7 + single-file WebGL2 lab, Python asset scripts | partial | Jet-to-Battroid transformation showcase + laser/explosion VFX; a tech demo with no gameplay loop |
| ethanslife0-commits/Mech-Game | Godot 4.8 GDScript | partial | "Mech" = mechanic: a shop-running narrative game (off-genre), but well-structured (autoload bus, headless tests) |
| ffxgamer/gunblaze | Godot web export | hollow | Only compiled artifacts (index.pck/wasm), no source; "Pacific Front" 3D mech game, unreadable |
| Hanviro/mecha | none | hollow | README of 11 bytes |
| Rharrison07/ansys-mechanical-2024-r2, ClientBlue553/camera-bits-photo-mechanic | Rust shells + docs site | hollow / unsafe | Off-genre; "software download" lure template (see end) |
| anventia/Mechanical-Keyboards, gofmanben/ECE-118..., kartik6388k-tech/Hertzian..., bajrang-dev/mechanism_of_action_prediction | misc | hollow (off-genre) | keyboards, robotics coursework, rail-wheel mechanics, ML notebook |

Counts: 12 read (index + file listings; 6 skimmed as off-genre), 2 solid, 2 partial, 8 hollow/off-genre.

## Design patterns that recur

- **Per-mech identity = a stat row + two weapons + one signature "ultimate", not just numbers.** overheat gives each mech maxHp, speed, accel,
  main gun, shoulder weapon, shoulder cooldown, a special and lockout length (takJohn/overheat:src/entities.js MECH_ROSTER). iron-veil gives each
  of 5 chassis its own windup/active/recovery timings, shot speed/interval, dash speed and projectile style plus a distinct ultimate
  (HublotCheung/iron-veil:src/combat.js, README.en.md chassis table). Why it works: 3-5 chassis that differ in verbs, not just HP, give replay value cheaply.
- **A "risk resource" that rewards aggression instead of punishing it.** overheat inverts the heat gauge: hits fill it, 80%+ is a red zone
  (+35% fire rate, +25% damage, 2x score), 100% locks until the player fires the special (takJohn/overheat:README.md, src/entities.js addHeat/isRedZone).
  iron-veil's EN gauge makes firing (12) and boosting (22) cost energy and guarding drain it (HublotCheung/iron-veil:README.en.md). Resource economy is the shooter's pacing spine.
- **Close-call mechanics as a second risk/reward channel.** overheat: graze band 8-9 px around the hurtbox pays points and vents 8% heat; graze
  is awarded only at closest approach (when bullet and player separate) so a graze and a hit never both pay (takJohn/overheat:src/entities.js ~L790-805).
  iron-veil: parry window 120 ms deflects, recovers EN and empowers the next hit (HublotCheung/iron-veil:src/combat.js parryWindow).
- **Bosses as multi-part, phase-gated targets.** overheat's bosses have destructible hardpoints (gatling arm, missile pod, claws) that must be
  sheared to expose a core and trigger a desperate phase; mid-boss has a one-shot weak point (fuel tank) (takJohn/overheat:README.md). iron-veil
  wardens have two phases and telegraph with a gun-glow ("wait for the muzzle to light") (HublotCheung/iron-veil:README.en.md, docs/REBUILD-v6.md).
- **Telegraph + grace-window "feel" constants.** iron-veil: 0.14 s input buffer, 90 ms coyote, 130 ms jump buffer, 0.8 s stagger, 100 impact
  threshold, 0.85 s hold-to-rescue (HublotCheung/iron-veil:src/combat.js, README.en.md). overheat: 1-frame hitstop on every kill, 0.13 s
  overheat-input buffer, 1.8 s spawn invulnerability (takJohn/overheat:src/entities.js).
- **Weapon-projectile-hardpoint cohesion as a written rule.** overheat keeps an always-on agent rules file: ballistic guns fire tracer shells
  with casings, plasma fires orbs, missile pods fire seeker missiles, every shot originates at the exact barrel (takJohn/overheat:.agents/rules/overheat-visual-cohesion.md). A cheap way to keep AI-generated art/FX coherent.
- **Two-mode content reuse.** iron-veil shares one simulation between arena duel and campaign (Campaign extends Battle, reusing move/hit/cast) and
  adds a training mode with a no-timer dummy (HublotCheung/iron-veil:docs/ARCHITECTURE.md).

## Software architecture patterns

- **Pure simulation separated from rendering/audio/DOM, with an explicit ownership table.** iron-veil's ARCHITECTURE.md lists each module with
  "Owns / Must not own" (combat.js: timings, no DOM; model.js: fighters, no Phaser; chassis.js: sprite pose selection, no mutable state). That
  made the sim testable under plain Node (HublotCheung/iron-veil:docs/ARCHITECTURE.md, tests/combat.test.cjs).
- **Fixed-timestep, injectable-dt sims enable deterministic tests.** iron-veil's `Battle(difficulty, seed 42, ...)` steps at 1/60 with explicit input
  objects (HublotCheung/iron-veil:tests/combat.test.cjs). overheat's encounter test runs every stage director at 30/60/120 fps with 0 and 48 s delays and
  asserts boss phase transitions, hitstop freeze and alarm timing within one dt (takJohn/overheat:scripts/encounters.test.mjs). Frame-rate independence got tested explicitly.
- **Director pattern for scripted stages.** overheat has Stage1/2/3Director classes with phase integers (mid-boss at fixed stage time, restart offsets) and a GameWorld holding entities, bullets, chain, hitstop (takJohn/overheat:src/stage1.js, src/entities.js).
- **Content-as-data for levels (iron-veil only).** Sector width, platforms as [x,y,w] tuples, enemies as [type,x], rescues, radio triggers and checkpoint x are plain data (HublotCheung/iron-veil:src/campaign-data.js). overheat, by contrast, hard-codes stages in 100-150 KB code files (takJohn/overheat:src/stage3.js ~150 KB) - hard to tune or generate.
- **Validated save snapshots with checkpoint semantics.** iron-veil saves a schema-validated localStorage snapshot at relay checkpoints; defeat restores that state (cleared enemies and rescues persist) (HublotCheung/iron-veil:docs/ARCHITECTURE.md, README.en.md). overheat only stores top-3 scores and CRT toggle (takJohn/overheat:src/ui.js).
- **Input as semantic actions with remap + gamepad + touch.** iron-veil: action definitions, binding validation, deadzone, touch layout editor, 48 bindings (HublotCheung/iron-veil:src/input.js, src/controls.js). overheat: keyboard, gamepad module with test, auto-detected touch HUD (takJohn/overheat:src/gamepad.js, README.md).
- **Audio engineered as a system.** overheat: BGM ducking on boss siren, pre-decoded 0 ms final-boss drop, a test for blocked-autoplay recovery and muted-restart race (takJohn/overheat:scripts/music.test.mjs, src/audio.js). iron-veil: all synth voices, so zero asset requests.
- **Evidence-recorded verification.** iron-veil logs "68/68 tests; Playwright full 3-chapter keyboard playthrough; 0 JS errors" and an explicit Limits section (no real phones/gamepads tested) (HublotCheung/iron-veil:docs/VALIDATION-v7.md).

## Systems and numbers worth copying

- overheat mech table: Vanguard HP 5 / speed 172 / accel 28 / lockout 1.01 s / shoulder cd 3.4 s; Razorwing HP 3 / speed 226 / accel 38 / atk x1.25 / cd 2.9 s / lockout 0.68 s; Juggernaut HP 7 slow, mortar. Glass-cannon vs tank spread on three axes (takJohn/overheat:src/entities.js MECH_ROSTER, README.md).
- overheat special durations: Razorwing overdrive 4.5 s, Juggernaut mega-beam 1.3 s; kill adds +6 heat (x1.2 multiplier in addHeat), chain caps at 8 with a 2.0 s chain timer, graze -8 heat only below 100 (takJohn/overheat:src/entities.js).
- overheat 3-act stage timeline: mid-boss at ~76-90 s, boss ~102-118 s, with a ~26-32 s boss-exit bridge; weapon level LV1-LV3 from pods, armor repair pods (takJohn/overheat:scripts/encounters.test.mjs).
- iron-veil chassis: HP 100-140, strike 13-20, shot 7-11; shot interval 0.42-0.65 s, shot speed 390-820, windup 0.12-0.24 s, recovery 0.22-0.36 s - heavy chassis = slow windup + big impact (HublotCheung/iron-veil:src/combat.js profiles).
- iron-veil core modifiers: Skirmish speed +12%, regen +20%, HP -12%; Siege HP +15%, impact +20%, speed -12%, regen -15%. Symmetric trade-offs, easy to balance (HublotCheung/iron-veil:src/combat.js modules).
- iron-veil defence: front guard -80% damage, drains EN, breaks at 0; boost mid-window evades ordinary hits but not ultimate fields; ultimate starts 45% charged in campaign vs 20% in arena; arena timeout decided on remaining HP percentage (HublotCheung/iron-veil:README.en.md).
- Campaign pacing: sectors 3200/3500/3800 px, 2 rescues + 1 relay + 1 warden each, no timer, 2 intermission upgrades, rescue count changes the ending (HublotCheung/iron-veil:README.en.md, src/campaign-data.js).

## Pitfalls seen

- **Genre mismatch from naming.** "Mech-Game" is a car-repair shop game; matches on the word "mech" included FEA software, photo tools, keyboards (ethanslife0-commits/Mech-Game:README.md). Poof should not infer genre from a title.
- **Binary-only or README-only repos** (gunblaze compiled Godot export with no source; Hanviro/mecha 11-byte README) give nothing reviewable; a "playable build" is not a source of truth.
- **Showcase instead of game.** jet-to-mecha-transform-pixel is a 18-second hook, transformation and laser VFX with PBR/Tripo/Blender pipeline but no player-input loop, enemies, or economy (dominonotesexpert/jet-to-mecha-transform-pixel:README.md, godot_project/scripts/main_controller.gd 57 KB). Spectacle first, systems never.
- **Monolith content files.** overheat's stage files are 100-150 KB and entities.js 103 KB with 67 Math.random calls, which hurts reproducibility; tests must drive the Director directly rather than a seeded run (takJohn/overheat:src/entities.js, scripts/encounters.test.mjs). Only iron-veil seeds its battle (seed 42).
- **Self-documented bug history shows where AI sims break.** overheat's comment "used to give the player a graze and a hit together" and the always-on cohesion rules show past defects: double-payout on near-miss, projectiles not aligned to hardpoints, upscaled blurry sprites (takJohn/overheat:src/entities.js ~L801, .agents/rules/overheat-visual-cohesion.md).
- **Balance stated, not measured.** Neither repo ships a simulation or balance gate for TTK, boss HP or heat fill rate; iron-veil's baseline matchup coverage is "25 chassis pairings" smoke-tested, not win-rate checked (HublotCheung/iron-veil:docs/VALIDATION-v7.md). Overheat even comments a +6% heat on kill added "so Vanguard & Razorwing reach Overheat reliably" - a tuning patch for a feel problem found by hand.
- **Verification gaps acknowledged:** no physical phone or gamepad testing; Safari/Firefox untested (HublotCheung/iron-veil:docs/VALIDATION-v7.md Limits).
- **Licence friction:** iron-veil is "noncommercial learning, all rights reserved"; overheat uses CC0 OpenGameArt audio with a credits test (takJohn/overheat:scripts/credits.test.mjs, HublotCheung/iron-veil:LICENSE). Copy patterns only.

## First-hand: Stitcher, built and ended (December 2026)

Not from the sweep: our own trial. A flying ten-metre mech against several enemies on an open coast, Godot 4.7.2, all bodies, moves
and effects made in code. Begun 2026-12-22, last night of work 2026-12-26 to 27, ended by the owner on 2026-12-27 after playing it:
"Stitcher is weakest of the three [...] the game itself has no hope to be developed into a real game through the movement feel, weapon
and combat feel." Repo `stitcher` (local), tag `push-best` = `f69c94d`; the code's map is `docs/ARCHITECTURE.md` there.

**What the last night changed, and what it did not.** 70 rounds, three builders, one judge model at a time:

| Measured | First round | Last round | Target |
|---|---|---|---|
| Speed on the ground / of the charge | 40 / 46 m/s | 63 / 100 m/s | 60-75 / 95 and more |
| Damage while the enemy is staggered | x1 | x1.9 | x1.8-2 |
| View beside the line to the enemy, beyond 35 m | 40 deg | 20 deg | 20 or less |
| Time in which the view turns by itself too fast | 10.3 % | 1.6 % | 3 or less |
| Joints that jerk with no cause, per minute | 146 | 1.9 in round 25, then the check fell silent; 7.6 in the game's own notes at the end | 3 or less |
| Attacks the body tells in the first 40 % of the wind-up | 64 % | 29 % | 90 or more |
| Goals met | 1 of 14 | 29 of 44 | |
| Judges' mark for motion, of 10 | 5.3 (first judge) | 4.7 (second judge) | |

The reference values (speeds, stagger, boost) were met and the feel was not. The numbers describe a fight without certain faults; none of
them says that moving and hitting is fun.

**What we would do differently** (our reading; the owner named only movement, weapon and combat feel):

- Nobody but bots and film judges tried the feel between the owner's sessions. One mech, one weapon and one enemy in the owner's hands
  should have come first, and nothing else until they liked it.
- Complaints were answered with rules: keep the player level, make the enemy wait, turn the salvo, six views for one claw attack.
  `game/open` and `game/mech` hold about 32,800 lines for three kinds of enemy. Each rule repaired a moment and took some control away.
- Wind-ups became harder to read while joints became smoother. Watch both numbers together.

**Parts worth reading again.** None was tried outside Stitcher; read what a file expects of its fight before moving it.

| File in `stitcher` | What it does |
|---|---|
| `game/mech/inertia.gd`, `game/tests/inertia_rules.gd` | every joint keeps its speed when a move is cut into another; 132 lines and the rules that test it |
| `game/open/balance.gd` | one stagger bar that every weapon fills, for both sides |
| `game/open/turns.gd`, `game/open/escort.gd` | who may attack now; where the second enemy waits so that he stays out of the duel |
| `game/open/yard_view.gd`, `game/data/view_data.gd` | the pilot's view and the pictures of a blow; good ideas, too many constants |
| `game/open/outlines.gd` | how much of the enemy is hidden, asked of the drawn bones |
| `game/open/veils.gd` | a wall between lens and fight pales away whole |
| `game/open/in_the_water.gd` | a fighter's image in the water says where and how high he flies |
| `game/open/joints.gd`, `moments.gd`, `gauge.gd` | instruments: jerks, attacks and hits with their times, all samples of a fight |
| `tools/bar.mjs`, `tools/watch.mjs`, `docs/BAR.md` | goals as checks over three seeded fights; one film of an ordinary fight with a list of its moments |
| `docs/research/feel.md`, `docs/research/camera.md` | how the reference game moves, staggers and frames, in numbers |

General lessons are in the ai-registry, domain `game-production`: `combat-camera-framing`, `reactive-character-motion`
(carry-joint-speed-through-a-cut) and `unattended-build-loop` (relative-wins-need-an-absolute-mark, prove-which-build-was-judged).

## What Poof should do for this genre

- Generate each playable mech as a data row (HP, speed, accel, two weapons, special, cooldowns) and validate that the roster spans at least 3 distinct archetypes on 3 axes (armor/speed/damage); reject rosters where one mech dominates on all.
- Require one self-feeding risk resource (heat/energy/ultimate charge) with explicit thresholds and a defined cap behavior (locks, vents, or overflows), and a unit test that it can be filled and spent in a normal stage.
- Put levels, waves and boss part lists in data files (JSON or tuples), not in code; require a stage timeline table (mid-boss time, boss time, exit bridge) and test it at 30/60/120 fps with dt injection.
- Seed all randomness in the sim; ban bare `Math.random` in gameplay code, route it through one seeded RNG so replays and encounter tests are deterministic.
- Bosses must have telegraphs, destructible parts or weak points, and at least two phases; validate that every boss has a reachable phase-2 trigger and an exit state.
- Add a combat-feel checklist as validators: input buffer, coyote/hit-grace, hitstop, invulnerability after spawn/respawn, bullet-graze dedupe against hit.
- Ship a headless playthrough (keyboard sim) with a result record (tests passed, JS errors, untested devices) as acceptance, not just "it builds"; separate sim, view, audio modules with an ownership table.
- Include a visual cohesion rules file (projectile style matches weapon type; shots spawn at hardpoints; no sprite upscaling) in the art prompts, and keep a credits/licence check test for imported audio.
- Start with one mech, one weapon and one enemy on flat ground, and add nothing until the owner has played it and likes how it moves, hits and is hit; passed checks, matched reference numbers and a judge's preference do not replace that (Stitcher met its speed and stagger targets and was ended for its feel).
- Let the owner set camera distance and lens with a controller in the hand before any framing rule is written, record them in body heights of the player's mech, then open the angle to the enemy only as the gap closes.
- Answer a complaint about feel by changing the move, its timing or its weight, not by adding a rule that steers, levels or waits for the player; list such assists and remove those nobody misses.
- Let one last step own the continuity of all joints when moves are cut into each other, drive the striking limb by the clock so it is there when the hit counts, and measure how early the body tells an attack before and after.

## Registry leads

- When a generated game stores its balance as constants buried in a 100 KB scene/stage file, extract them to data and add a sweep/regression test, because feel patches (e.g. "+6% heat so every mech reaches overheat") are otherwise invisible and unrepeatable. (confidence: medium)
- When awarding a bonus for near-misses (graze/parry), pay out at closest approach and dedupe against hit events, because paying on band entry produced graze-plus-hit double rewards. (confidence: medium)
- When mining repos by keyword for a genre, gate on a runnable-source and genre-match check before reading, because most of 12 matches here were off-genre, binary-only or lure repos. (confidence: high)

## Safety note

ansys-mechanical-2024-r2 and camera-bits-photo-mechanic (high-star, brand-name "Windows 10/11 download" READMEs with identical templates, `Status Working`/`Stable` badges, `files/*.rs` shells) match the fake-cracked-software lure pattern. Not executed, only listed. Treat as unsafe.
