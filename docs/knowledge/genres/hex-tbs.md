# Heroes of Might and Magic 3 style turn-based strategy - field playbook
> Mined 2026-12-17 from 10 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

Only 2 of the 10 repos are real HoMM-style games (adventure map + heroes + towns + hex battle): realmforge x2 (same working title, different authors). The rest are adjacent (tactical-only, Diplomacy-likes, Civ-likes) or off-genre search noise. Findings are weighted accordingly.

## Sample
| repo | stack | verdict | what it is |
|---|---|---|---|
| marcelcarabin/realmforge | Rust workspace (8 crates), macroquad, RON data | solid | Full HoMM-like: 3 factions, generated + authored maps, towns, hex battles with sieges, AI at 3 difficulties, saves, hot-seat, wasm |
| permgps/homm3 | TypeScript, PixiJS + React + Zustand, Vitest | solid | Browser HoMM3-like ("Realmforge"): seeded 72x72 map, A* movement, hex battle, calendar; 86 test files, ~59k LOC; roadmap by "mechanic briefs" |
| Shamil-G/HoMM | Rust (lib + macroquad main), headless bins | partial | Hex battle only: stacks, initiative, flanking, scouts, a solver bot; difficulty = loss budget vs. an optimum; no adventure map yet |
| kovalovkirill03-coder/powstania-pl | vanilla JS, Electron + Android wrapper | partial | 20 historical campaigns / 68 hex battles (~20x13 field), 3 languages; headless auto-battle tuner scripts |
| hectoreccles/europe-domination-game | TypeScript/Preact, Vitest, Python+ONNX AI | partial | Province-level grand strategy (Diplomacy-like), strict deterministic engine, trained AI; not hex/heroes |
| vivogf/waltz-of-empires | Go core + Kotlin Android, gomobile | solid (off-genre) | Diplomacy clone, simultaneous orders; big contract-test suite; not HoMM |
| Anas-Interactive/Civilization-Folk-Battles | Godot 4.8 GDScript | partial | Civ-like fork of Civ2025 (cities, fog, units); leftover `main.gd.orig`; no tests |
| mp16039/Project-Net-Zero | single 294 KB HTML | partial (off-genre) | Mayor sim 2026-2050, 6 regions; policy/energy turn game |
| Zaaler/homm3-map-builder | Python ML pipeline | partial (off-genre) | Learned/diffusion map generator for real HoMM3 .h3m maps; course project |
| cccccjjjjoker/wotr-heroes-equipment-mod | C# mod data (Pathfinder WotR) | off-genre | Item blueprints for a CRPG; name-collision only |
| miladadang/hommeless | HTML | hollow | Clothing-brand landing page; false match on "homm" |

## Design patterns that recur
- Seven-tier creature ladder per faction with weekly growth, gold plus one rare resource at the top tier: the spine of the economy and the content to author. (marcelcarabin/realmforge:crates/content/data/units.ron, permgps/homm3:docs/mechanics/creature-balance.md)
- Weekly event table drawn by weight, with a special roll in each month's first week, gives the calendar surprise without scripting. (marcelcarabin/realmforge:crates/content/data/weeks.ron)
- Attack-versus-defense gap as a percent damage modifier with hard caps, shooters halved in melee or at long range, defend adds a defense bonus. Both HoMM-likes arrive at the same shape. (marcelcarabin/realmforge:crates/combat/src/damage.rs, permgps/homm3:docs/mechanics/core-numbers.md, Shamil-G/HoMM:src/battle/damage.rs)
- Stacks are one unit with a count and pooled HP; kills = damage / hp, so one rule covers a 1-creature and a 200-creature stack. (marcelcarabin/realmforge:crates/combat/src/damage.rs, Shamil-G/HoMM:src/battle/damage.rs)
- Dependency-chained town buildings (hall line, fort, market, guilds, dwellings with `requires`) as the progression tree. (marcelcarabin/realmforge:crates/content/data/buildings.ron)
- Hex battle with initiative order, wait/defend, retaliation, obstacles, auto-resolve and a "quick battle" skip, because the genre's biggest pain is battle count. (permgps/homm3:README.md, marcelcarabin/realmforge:README.md)
- Neutral guards scaled by object value and zone value, with weekly neutral growth. This drives risk/reward on the map. (permgps/homm3:docs/mechanics/core-numbers.md, permgps/homm3:src/game/mapgen)
- Authored scenario files alongside generated maps (3 RON scenarios), so story and goals do not depend on the generator. (marcelcarabin/realmforge:crates/content/data/scenarios/)
- Tactical-only variants differentiate with a single new axis (flank/rear bonuses, scouts, hidden units) rather than a full strategic layer. (Shamil-G/HoMM:src/battle/surprise.rs, Shamil-G/HoMM:src/battle/ai.rs)

## Software architecture patterns
- Pure logic crates/modules with no rendering, seeded RNG passed in explicitly, UI is a thin shell over a `GameSession`/`dispatch(command)` entry point. This is the pattern that made both solid repos testable and AI-simulatable. (marcelcarabin/realmforge:CLAUDE.md, permgps/homm3:docs/architecture.md)
- Single shared contract crate/module (`realm-core` types) that only changes deliberately, with workers each owning one crate. A workable way to run parallel agents without merge collisions. (marcelcarabin/realmforge:.agents/project.md, marcelcarabin/realmforge:CLAUDE.md)
- Machine-enforced layering: a test reads the imports and fails on forbidden dependencies, on `Math.random`/`Date.now`/DOM globals in core, and on player-facing strings outside `i18n/`. (permgps/homm3:src/architecture.test.ts)
- Content as data: RON files (units, buildings, spells, heroes, artifacts, sets, upgrades, weeks, scenarios) loaded by a content crate; TS tables by id in `game/content`. Balance scalars isolated in one `config.ts`. (marcelcarabin/realmforge:crates/content/data/, permgps/homm3:docs/architecture.md)
- Unified bonus records (type, value, mode, source, duration, limiter) collected for heroes and battle units instead of ad-hoc stat patching. (permgps/homm3:docs/architecture.md)
- Versioned saves with a migration chain (`SAVE_VERSION` = 10, one step per version) and frozen save fixtures replayed in tests. (permgps/homm3:src/game/save.ts, vivogf/waltz-of-empires:core/internal/game/migrate.go, vivogf/waltz-of-empires:core/contract_saves_v1_test.go)
- Event streams per module (`BattleEvent`, `TownEvent`, ...) unioned into `GameEvent` so UI presenters and audio react without polling. (permgps/homm3:docs/architecture.md)
- Headless balance harness: AI vs AI over many seeds and every faction pairing, recording winner, days, battles, built buildings, fielded creatures, slowest turn, panics. (marcelcarabin/realmforge:crates/game/examples/sim.rs, kovalovkirill03-coder/powstania-pl:tools/sim/hexsim.js)
- Golden-master tests recorded from whole AI games; any deliberate rule change requires an explicit re-record. (hectoreccles/europe-domination-game:README.md)
- Rules researched into per-mechanic briefs with source links, "reference vs. what we change", and an index-checker script, before code. (permgps/homm3:docs/mechanics/core-numbers.md, permgps/homm3:scripts/check-mechanics-index.mjs)
- AI keeps no private state and uses no hidden randomness; its choice follows from the session alone, and it respects fog. (marcelcarabin/realmforge:crates/ai/src/lib.rs)

## Systems and numbers worth copying
- Damage gap model A (reference-faithful): +5% per attack point up to +300%, -2.5% per defense point down to -70%, shooters x0.5 in melee or beyond 10 hexes, luck doubles/halves. (permgps/homm3:docs/mechanics/core-numbers.md, Shamil-G/HoMM:src/battle/damage.rs)
- Gap model B (flatter, original numbers): +4% per point capped +120%, -3% per point capped -60%, defend bonus = max(2, defense/5), long range at 10. Tighter caps make stat inflation less swingy. (marcelcarabin/realmforge:crates/combat/src/damage.rs)
- Large stacks: roll at most N dice and scale (realmforge cap 100; reference cap 10 then x N/10), then floor. Keeps per-blow cost bounded. (marcelcarabin/realmforge:crates/combat/src/damage.rs, permgps/homm3:docs/mechanics/core-numbers.md)
- Movement: day base from slowest stack speed (1300 at speed 0 up to 2000 at 11+), straight step 100 grass, 125 rough, 150 sand/snow, 175 swamp, diagonal x1.41, roads 75/65/50. (permgps/homm3:docs/mechanics/core-numbers.md)
- Hero level thresholds 0, 1000, 2000, 3200, 4600, 6200, 8000, 10000, 12200, 14700, 17500, 20600; then each step x1.2; battle XP = enemy HP killed. (permgps/homm3:docs/mechanics/core-numbers.md)
- Mine income per day: 1000 gold, 2 wood, 2 ore, 1 rare; neutral stacks +10% per week with fractional carry. (permgps/homm3:docs/mechanics/core-numbers.md)
- Original-content tier-1 line: 6 HP, 3 attack, 2 defense, 1-3 damage, speed 4, growth 14, 40 gold; tier-2 shooter 12 HP, 12 shots, 120 gold, growth 10. A usable seed for generated factions. (marcelcarabin/realmforge:crates/content/data/units.ron)
- Difficulty as loss budget: a search solver ("God") plays the battle many seeds, mean loss = optimum; allowed loss = optimum x level factor (God 1.1, Expert 1.5, Average 1.75, Novice any win), with factors measured not guessed. Replaces hand-tuned enemy stats. (Shamil-G/HoMM:src/battle/difficulty.rs, Shamil-G/HoMM:DESIGN.md)
- Creature value method: faction strength = sum over tiers of value x weekly growth, with tier corridors; use the median, not max, as anchor because neutral dragons distort it. (permgps/homm3:docs/mechanics/creature-balance.md)
- Map generator quality gate: thresholds calibrated on a corpus of 330 human-made maps, with a 31-feature "design gap" check. (Zaaler/homm3-map-builder:brain/KNOWLEDGE.md)

## Pitfalls seen
- Tactical-only repos stall before the adventure/town layer; the README promises a game, the code is a battle sandbox. (Shamil-G/HoMM:DESIGN.md plan items 2-3 not present in src/)
- Monolithic UI files: realmforge's `world/adventure.rs` (1573 lines) and `session.rs` (1568) and `main.rs` (941) grow past readable size while logic crates stay small. (marcelcarabin/realmforge:crates/app/src/world/adventure.rs)
- Verbatim reference data ingestion: permgps copies the reference creature rows into a test table and rules numbers 1:1, guarded by an explicit legal-boundary doc; names, text and art must be original. Without that boundary the genre invites IP trouble. (permgps/homm3:PROJECT.md section 2, permgps/homm3:docs/mechanics/creature-balance.md)
- Wording conflicts in the reference (range penalty at exactly 10 hexes) are silently resolved differently by different builds. Record the choice. (permgps/homm3:docs/mechanics/core-numbers.md)
- Forked-project residue: backup files and no tests in the Civ fork; behaviour cannot be regression-checked. (Anas-Interactive/Civilization-Folk-Battles:scripts/main.gd.orig)
- Global-script JS with `vm` shimming to test it (regex-stripping `const` to `var`) is fragile; hex battle code reads a global `B`. (kovalovkirill03-coder/powstania-pl:tools/sim/hexsim.js, kovalovkirill03-coder/powstania-pl:web/js/hexb.js)
- Generated-map validity: learned generators produced 0% valid maps before repair, 70-80% after, failing on dropped or cut-off start towns; user review still found weak terrain and misplaced guards, roads stopping one tile short of entrances. (Zaaler/homm3-map-builder:brain/KNOWLEDGE.md)
- Keyword search "homm" returns unrelated repos; judge relevance from mechanics, not names. (miladadang/hommeless:README.md)

## What Poof should do for this genre
- Scaffold as pure-logic core + content-as-data + thin renderer; never put rules in scene or UI code. Expose one `dispatch(command)`/`GameSession` entry so bots, tests and UI share it.
- Generate the content tables first (7 tiers x N factions, building tree with `requires`, weekly growth, week-event weights) and validate them with a schema and a tier-corridor check before any art.
- Require a seeded RNG everywhere (no `Math.random`, no wall-clock) and enforce it with a lint-style test over the core folder; same seed must replay the same game.
- Ship a headless sim harness in the first pass: AI vs AI across every faction pairing and map size, reporting win-rate skew, game length, unused buildings/creatures, slowest turn, and any panic. Treat a faction below or above a win-rate band as a failing gate.
- Gate generated maps: start towns reachable, guards scaled to zone value, roads connect to entrances, resource parity across seats. Add these as validators, not prompts.
- Pin damage formula caps and movement costs in a single config file and unit-test the boundary values (equal stats, cap hit, shooter penalty at the threshold distance).
- Version the save format from day one, keep frozen fixture saves in tests, and require a migration for every state-shape change.
- Insist on original names, art and text. If the user asks for "HoMM-like", reuse mechanics and numbers only and record the legal boundary in project docs.

## Registry leads
- When agents build a game in parallel, give each worker ownership of one logic crate and make the shared contract crate change-only-by-explicit-request, because shared types are where parallel agents collide. (confidence: medium)
- When a game's rules are derived from a reference game, write a per-mechanic brief that records the source number, any conflict between sources, and the deliberate deviation, because otherwise differing builds silently diverge and cannot be audited. (confidence: medium)
- When you need difficulty levels for a stochastic combat, measure an optimum with a solver over many seeds and set levels as multiples of it, because hand-tuned enemy stats drift whenever unit numbers change. (confidence: low)
