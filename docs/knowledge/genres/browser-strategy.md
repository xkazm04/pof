# Travian-like browser strategy game - field playbook
> Mined 2026-12-17 from 14 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

## Sample
| repo | stack | verdict | what it is |
|---|---|---|---|
| tranduckien2311-sudo/ogame-offline | React 18 + Vite + TS, vitest PWA | solid | Offline OGame clone: 19 buildings, 16 researches, 25 ships, bot archetypes, lifeforms, 32 engine tests |
| CrudeTree/highkeep | plain JS, python server, PWA | solid | Walled-city builder, 56 AI lords + envoys/diplomacy, solo or 10-seat shared island |
| n1bess/planet-iv | PHP 8.3, SQLite/MySQL, cron tick | solid | Real persistent-server Mars OGame/Travian-style: sectors, alliances, market, quests, 40+ PHPUnit files |
| lukaspock/flatan | TS monorepo (shared/server/client), WS rooms | solid | Catan + armies/ships; pure shared rules, server-authoritative, journal+snapshot, bots, Playwright |
| zman300z/misaligned | React + Zustand + Vite, vitest | solid | Satirical spread/kill-switch sim; pure seeded `src/sim`, all numbers in `src/data/balance.ts` |
| rednebula100/tidal-chronicle | vanilla JS + Vite, node:test | solid | Korean 36-turn river/water strategy, forecast function, validated saves, browser QA script |
| CanonVault/nine-grounds | single HTML file | solid | Simultaneous-order hex wargame (Sun Tzu), no dice, AI-vs-AI balance scripts in `tools/` |
| nikolaykolibarov/lararust-cartel-wars | Laravel-Rust + Postgres + React/three | solid | Cartel compounds, squads, logistics, opt-in PvP raids; Rust integration tests per spec |
| SyntheticAutomation/emberveil | plain JS + three.js, no build | solid | Huge city->space 4-civ game (100 city levels, 275 commanders); in-browser QA suite |
| Erafaber/erafaber | Node + three.js, signed-order chain | partial | "Your AI runs your land": deterministic re-executed ledger, MCP helper; ambitious, mostly docs/vectors |
| Fabsi1989/project-galaxy | one 88 KB game.js, Supabase | partial | OGame-like with guest/account and DE/FR/ES/PL i18n; monolithic file, no tests |
| Kw4s1990/OGame-MultiTool | userscript/extension | partial (off-genre) | Calculators/helper for existing OGame; not a game |
| acelarper/travian-reports | HTML + 31 screenshots | hollow | Image gallery of Travian reports, no game |
| n3ogames/n3ogames.github.io | static site | hollow (off-genre) | Studio marketing page for mobile games |

## Design patterns that recur
- Exponential cost curve per level plus a queue/timer: cost = base * factor^(level-1), time derived from cost and a speed-building. OGame-family repos do this directly (ogame-offline:src/engine/formulas.ts `getBuildingCost`, `getBuildTimeMs`; project-galaxy:game.js `buildingCost` uses 1.5^level and research 1.7^level; highkeep:js/data.js `COST_GROWTH=1.6, TIME_GROWTH=1.5, MAX_LEVEL=10`). It is the genre's core "one more upgrade" loop.
- Sink-and-cap structure so the economy cannot run away: storage caps per level (highkeep `storePer`), Keep-gated max building level (highkeep:js/data.js Keep description), deposits that deplete into a residual 20% output (planet-iv:config/game.php `residual_percent`), points = invested cost / 100 (planet-iv same file).
- Protection windows against griefing: 30-minute new-city shield, shield after being sacked (highkeep:README.md); planet-iv has `protectionSeconds` and `assertAttackable` (n1bess/planet-iv:src/Game/CombatService.php); cartel-wars has shields, cooldowns, loot caps (nikolaykolibarov/lararust-cartel-wars:docs/roadmap.md).
- Combat is a small pure function of two strengths, not a per-unit sim: winner takes all, loser's losses = (weak/strong)^1.5 (planet-iv:src/Game/CombatService.php `resolve`). Cheap to test and explain; ogame-offline instead copies OGame rapid-fire/shield-bounce rules and tests them (ogame-offline:src/engine/engine.test.ts lines on "<1% shield bounce", "rapid fire").
- Single-player fakes the "living server" with AI archetypes: miner/turtle/raider bots with weighted spend tables and utility scoring, no LLM (ogame-offline:docs/specs/muse3-bot-diplomacy.md, src/ai/botEngine imported in economy.ts); 56 rival lords with envoys and coalitions (CrudeTree/highkeep:js/diplomacy.js).
- Time pacing multipliers are explicit named constants: PACE/SLOW/TEMPO stretch building, marching and envoy time separately (highkeep:js/data.js). Lets a real-time game be tuned for casual play without touching formulas.
- Explainable results: a "Why?" breakdown of attack/defence parts (nine-grounds:README.md `defParts`/`atkParts`), battle reports with frozen snapshots (cartel-wars:docs/adr/0002-inventory-and-operations.md), `forecast()` preview before ending a turn (tidal-chronicle:tests/world.test.js).
- Asymmetric factions/archetypes through a data table, not code branches: 7 states x 9 grounds volvelle table (nine-grounds:README.md), race/class/officer bonuses (ogame-offline:src/engine/formulas.ts), archetype enums (flatan:packages/shared/src/rules/archetypes.test.ts).
- Anti-turtle/anti-snowball end conditions: legacy declaration then fame tiebreak at turn 36 (tidal-chronicle:README.md); turn limit counted in balance tools (nine-grounds:tools/balance.js).

## Software architecture patterns
- Pure simulation separated from UI and enforced by lint: `src/sim` and `src/data` may not import React/Zustand/window/localStorage; state in, new state out, seeded RNG inside the state, so seed + actions replays a match (zman300z/misaligned:DECISIONS.md decision 10, src/sim/engine.ts header). Strongest single architecture lesson in the sample.
- Shared rules package used by both server and client, server sends only a per-player view (never full state): flatan:apps/server/src/game.ts header (`buildView`, "server NEVER sends GameState"); persistence = journal entries through a pure `reduceEntry` so "snapshot + replay" is identical (same file).
- Content as data in one tunable file: "Everything tunable about the game lives in this file" (highkeep:js/data.js), `src/data/balance.ts` with ~20 named config groups (misaligned), `config/game.php` versioned in code "instead of the database so changes are traceable and testable" (planet-iv:config/game.php).
- Time handling splits into two models. Real-server: cron `tick` processes due events every minute (planet-iv:README.md `php bin/console tick`). Client-only: catch-up on load, chunked into 500 ms steps with a 15-minute cap (highkeep:js/engine.js `tick`); emberveil advertises "offline catch-up that never punishes absence" (SyntheticAutomation/emberveil:README.md, game.js `offlineCatchUp`). Use event timestamps (ends-at), not interval counting.
- Save validation as a schema: whitelisted-id, bounded-integer, length-limited validator re-derives expected world from seed and rejects mismatches (rednebula100/tidal-chronicle:src/save-format.js); highkeep versions saves (`st.v !== 1`) and migrates old world sizes, keeping a `.first-island` backup copy (highkeep:js/engine.js `load`).
- Multi-tab / no-server multiplayer through deterministic re-execution of signed commands, fixed tick, no wall clock (Erafaber/erafaber:docs/DESIGN.md "Ledger of signed commands, re-execution"). Notable single instance; high risk and mostly design docs.
- DB transaction discipline for contested actions: "acquire the compound lock first", reservations and cargo debit exactly once, no double-assigned squads (nikolaykolibarov/lararust-cartel-wars:docs/adr/0002-inventory-and-operations.md; tests/conflicts.rs, logistics.rs).
- Tests that matter: formula tests (cost, build time, storage, determinism with seeded PRNG: ogame-offline:src/engine/engine.test.ts), integration tests per service (planet-iv:tests/Integration/CombatTest.php, 30+ files), translation coverage test (planet-iv:tests/Unit/TranslationCoverageTest.php), docs generated from game formulas with a QA test that fails on drift (emberveil:README.md, qa.js), AI-vs-AI win-rate scripts (nine-grounds:tools/balance.js).
- Deploy as static PWA on GitHub Pages with CI lint+test+build (misaligned:README.md, tidal-chronicle:README.md, highkeep:README.md).

## Systems and numbers worth copying
- OGame build time: hours = (metal+crystal) / (2500 * (1+robotics) * 2^nanite * ecoSpeed), floor 1 s (ogame-offline:src/engine/formulas.ts `getBuildTimeMs`).
- Highkeep curves: dwelling pop 60*l*1.1^(l-1); field production 50*l*1.1^(l-1); storage 3000*l*(1+0.12 l); march capacity 100l+20l^2; wall space 20l+5l^2; costs rounded to multiples of 5 (highkeep:js/data.js). Quadratic capacity vs exponential cost gives diminishing but visible returns.
- Wild-land conquest gives +4% production per land level, held-lands count limited by Keep level (highkeep:js/data.js `LAND_BONUS`).
- Planet IV: 50x50 map, 13 fields per sector, start 50,000 credits / 2,000 steel, new-sector cost = 20 * (sectors)^2, terrain multipliers for deposits (polar water x3, volcano uranium x3) (planet-iv:config/game.php). Quadratic expansion cost is a simple soft cap on sprawl.
- Combat loss exponent 1.5 with winner-takes-all rounding gives decisive but not binary outcomes (planet-iv:src/Game/CombatService.php).
- Misaligned: three-phase tension (spread while harmless, flip, race a kill switch); alarm per region plus global alarm, "bubbles" as active-click income layered on passive income (misaligned:src/data/balance.ts ALARM, BUBBLES, ECONOMY). Good template for non-war strategy with a clock.
- Tidal-chronicle: 3 orders per season, 36 seasons, visible forecast of flows and an 8-turn trial basin for comparing options (tidal-chronicle:README.md). Short, bounded session with preview is more finishable than an endless OGame loop.
- Bot sets: 6 miners / 6 turtles / ... with difficulty tiers (ogame-offline:src/engine/economy.ts BOT_PROFILES).
- Cartel-wars acceptance gates per release (no double deployment, loot caps, target locking) as a roadmap table (cartel-wars:docs/roadmap.md).

## Pitfalls seen
- Monolithic files: project-galaxy ships an 88 KB `game.js` with a ~15 KB inline translations blob, no tests, state mutated globally (Fabsi1989/project-galaxy:game.js); nine-grounds is one 130 KB HTML plus 25 hand-copied `versions/` snapshots (CanonVault/nine-grounds). Hard for an agent to edit safely.
- Client trusts itself: "the server trusts what each player's browser tells it" (highkeep:README.md); project-galaxy's `config.js` ships a Supabase URL/publishable key to the browser, so safety depends entirely on row-level security that is not in the repo.
- Real-clock logic in a pure engine hurts determinism: ogame-offline formulas default `now = Date.now()` in many signatures (src/engine/formulas.ts), unlike misaligned's day-tick. Fixture tests must inject time.
- Spec-first drift: massive generated specs (ogame-offline:docs/specs/muse1-4, erafaber NOTES.md 440 KB and BACKLOG.md 115 KB, tidal-chronicle:MASTER-SPEC.md) outweigh implemented code; erafaber README itself states "Planned, not built" for its headline idea.
- Off-genre or empty repos match the keyword: a screenshot gallery (acelarper/travian-reports) and a studio website (n3ogames) - filter by the presence of a tick/build/resource loop.
- Localization debt: German/Vietnamese/Korean source text and comments (planet-iv README note, ogame-offline BOT_PROFILES names) make AI-authored content hard for others to maintain; planet-iv guards this with a translation coverage test.
- Rooms in memory die on server sleep (flatan:README.md cold start note); persistent journals fix it but only if deployed with a DB.
- Balance constants that were "adjusted so all buildings are reachable in the first days" by hand (planet-iv:config/game.php header) show tuning done without a simulator; only nine-grounds actually ran thousands of AI games.

## What Poof should do for this genre
- Generate the economy as a single data module (resources, buildings, base cost, growth factor, base time, caps, protection constants) and keep the sim pure and seeded; forbid UI/storage imports in the sim with a lint rule.
- Always emit a headless balance script: run N bot games / N simulated days, print time-to-level-X, win rates per faction, first-to-fall, and fail the validator if any faction is outside a band (pattern from nine-grounds:tools/balance.js).
- Require an economy sanity check: cost growth factor vs production growth, storage caps vs most expensive next upgrade (otherwise an upgrade is unaffordable forever), and a time-to-first-upgrade under a minute.
- Specify offline progression explicitly: choose stamp-based catch-up with a documented cap, and test that closing the tab and reopening yields the same state as continuous play.
- For solo mode, generate AI rival archetypes with weighted spend tables and a difficulty tier, and add protection windows plus attack-report screens so the world feels alive and the player can read why they lost.
- If multiplayer is requested, put rules in a shared package, send per-player views, wrap contested mutations in a transaction with a lock, and add tests for double-spend/double-assignment.
- Validate saves with a versioned schema and migration, and add a single "export/import JSON" feature.
- Reject scope blowups: cap first deliverable to resources, 8-12 buildings, 4-6 units, one combat function, one bot archetype loop, then expand.

## Registry leads
- When building a tick-driven economy game, put every tunable number in one data module and have a headless script sweep it, because only the repo that ran thousands of AI games (nine-grounds) could state faction win rates (confidence: medium).
- When a game has both a pure sim and a UI, enforce the boundary with lint rules (no DOM/storage/framework imports in sim), because it is what made seed+actions replay and deep-freeze mutation tests possible in misaligned (confidence: medium).
- When searching for genre repos by keyword, require a loop signal (timers, resources, build queue) before treating the repo as evidence, because 2 of 14 hits were an image gallery and a studio site (confidence: high).
