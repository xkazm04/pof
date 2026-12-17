# Mad Max style vehicular racing/combat - field playbook
> Mined 2026-12-17 from 13 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

Caveat up front: the bucket is thin on true wasteland combat racing. Exactly one repo is Mad Max-shaped in spirit (Lpierzina/SpaceWastelandRacer, "wreck racing" through debris), one is top-down vehicular combat (yashpxl/tokyo-drift), and the rest are plain arcade/sim racers. Findings about racing structure are well supported; findings about weapons/hazards/ramming rest on 2 repos and are marked.

## Sample
| repo | stack | verdict | what it is |
|---|---|---|---|
| Lpierzina/SpaceWastelandRacer | TypeScript, Three.js, Vite, Vitest, Electron | solid | 10-circuit anti-grav wreck-racing campaign, parts economy, ship abilities, rivals, 234 tests |
| yashpxl/tokyo-drift | JS canvas, zero-dep Node server, WebSocket rooms | solid | top-down 16-bit vehicular combat: kill-unlocked weapons, police vs civilian roles, 30-player rooms |
| Xzhisan/volt-4wd | plain JS, WebGL2, single-file build | solid | arcade drift racer: 40 cars, 9 bidirectional tracks, 32 shortcuts, drift-credit scoring, 10+ regression scripts |
| ololo-dev/apex-lap-gemini-4-carbon-blender | TypeScript, Three.js, Vitest, Blender-made glTF | solid | one-circuit time trial plus 4-car race; browser-free deterministic core with headless CLI |
| windowod/northline-rally | Godot 4.8 GDScript | partial | single 1.99 km gravel stage, generated pace notes, local best time, smoke test; roadmap lists half the features |
| n201n/fayfa-rush | JS, Three.js/WebGL2, Node tests | partial | 6.78 km mountain road from elevation data, 5 AI rivals, AR/EN (docs read; src not deeply read) |
| rajarshichakraborti/blr-highway-rush | JS, Cloudflare worker + DB | partial | 27 routes, 15 cars, career/garage, multiplayer rooms; huge sprawl, 45 versions in a week |
| ZellZZZZ/cold-smoke-racer | JS, WebGPU/WebGL2, single HTML | partial | snow racer reworked from a ski game; its own review doc lists P0 track-design flaws |
| VigneshMC-creator/apex-rush | React, Three.js, Vite | partial | free-roam car showcase (cockpit, gears, wipers, 3 licensed GLB cars); not a race |
| sahil9024ai/lights-out | single 600 KB HTML, Electron installer | partial | pixel F1 manager/racer using real 2027 teams and drivers; ships a prebuilt .exe |
| baotrongnh/cih-hospital-lucky-race | React + Phaser | hollow | hospital-event raffle: animated ambulances race to pick a winner; not a game |
| nawaf-al-hussain/RacingGame | Python scripts around captured bundle | hollow | byte-for-byte rehost of someone else's deployed game; nothing authored |
| SunWayGamesDEV/Pet-Racer-Community-Launcher | none (README + images) | hollow | launcher for a 2001 game; no game code in repo |

## Design patterns that recur
- **Rubber band kept light and one-sided**: AI speed is a base 0.88 plus skill, nudged by only +/-0.06 when the player is >350 behind or >450 ahead; difficulty then shifts rival pace by -6%/+4% and skill, never the player's ship. Works because the player feels fair racing, not scripted. (Lpierzina/SpaceWastelandRacer:src/game/ai.ts, src/game/difficulty.ts)
- **Per-vehicle signature ability, once per lap**: tow hook, phase dash, ram charge, EMP; every ship suits one track where it charges twice. This is the closest thing in the bucket to wasteland vehicular combat and it keeps combat out of a pure lap-time contest. (Lpierzina/SpaceWastelandRacer:src/data/racers.ts, src/data/ships.ts)
- **Reward unlock ladders that gate content, not just stats**: kills unlock weapons (MG 0, rocket 5, laser 10, nitro 12, heavy 15) so the match escalates mid-round; resets each round while career XP persists. (yashpxl/tokyo-drift:src/config.js, README.md)
- **Skill-expression meter that converts risk into time**: drift time credits seconds back (0.1/s, 0.15/s after 2 s, 0.2/s after 6 s; +5 s for longest drift) and a "perfect nitro" window adds 28 km/h; a player can finish later on the clock and still win. Makes the core verb readable. (Xzhisan/volt-4wd:README.md, src/race.js)
- **Variable routes / shortcuts as risk-reward**: forks with ten routes between divider walls (some short and risky, some long and clear); 32 shortcuts across 9 bidirectional tracks. (Lpierzina/SpaceWastelandRacer:README.md, Xzhisan/volt-4wd:README.md)
- **Track-specific hazards authored as set pieces** (crusher gates, ash storm that blinds sensors, tractor beams, solar flares) rather than generic obstacles; each circuit also changes the payout form (money vs parts). (Lpierzina/SpaceWastelandRacer:README.md, src/game/economy.ts)
- **Ghost + local best as the cheap retention loop** in every time-trial entrant. (ololo-dev/apex-lap-gemini-4-carbon-blender:src/core/ghost.ts, Xzhisan/volt-4wd:README.md); the rally game lists it as a planned feature (windowod/northline-rally:README.md)
- **Pace notes derived from road geometry**: scan centreline in 8 m steps, flag >=15 deg turn, grade by angle, show "Left 6, 50 m" within 150 m. Cheap co-driver readability that transfers to any racing track. (windowod/northline-rally:docs/pace-notes.md); the space racer offers a HUD corner-call toggle too (Lpierzina/SpaceWastelandRacer:src/core/save.ts)
- **Narrative frame around wrecks**: a campaign mystery ("who fired first?") delivered through collectible logs and four faction voices gives purpose to the debris setting. (single instance: Lpierzina/SpaceWastelandRacer:docs/CAMPAIGN.md)

## Software architecture patterns
- **Pure deterministic sim core, rendering and DOM outside it.** Fixed 1/60 s step, no `three` imports in `src/core`, the same code runs the browser demo and a headless CLI printing one JSON line. Enables lap-time regression tests. (ololo-dev/apex-lap-gemini-4-carbon-blender:AGENTS.md, src/core/simulation.ts) Same idea at 120 Hz sim step (n201n/fayfa-rush:AGENTS.md) and "keep physics step decoupled from frame rate" (Xzhisan/volt-4wd:CONTRIBUTING.md).
- **Content as data, rules as pure functions.** Tracks, ships, parts, prizes, factions live in `src/data/*`; economy/campaign/ai functions in `src/game/*` return new save objects and are unit tested. (Lpierzina/SpaceWastelandRacer:src/data/, src/game/economy.ts, test/economy.test.ts)
- **Seeded PRNG for everything procedural** (mulberry32 for track generation; fixed city seed so every player in a room sees the same map; seeded race sim for fair results). (Lpierzina/SpaceWastelandRacer:src/core/rng.ts, yashpxl/tokyo-drift:src/config.js, baotrongnh/cih-hospital-lucky-race:AGENTS.md)
- **Versioned save with migration** (SAVE_VERSION 8; old saves "still load" after a rename). (Lpierzina/SpaceWastelandRacer:src/core/save.ts, README.md)
- **Verification is a script suite, not a vibe.** volt-4wd ships a dozen `checks-*.mjs` (laps, models, HUD, replay, visibility) plus a driver bot that plays every fork combination on every track in both directions to produce a time-trial sheet, asserting it never bypasses steering or jump physics. (Xzhisan/volt-4wd:CONTRIBUTING.md, checks-laps.mjs) Space racer: 234 test cases incl. "AI pilots complete a 3-lap race in a sensible time" and one test file per track. (Lpierzina/SpaceWastelandRacer:test/race.test.ts)
- **Server-authoritative minimal multiplayer**: zero-dependency Node server, rooms capped at 30, fill-first matchmaking, batched state at 15 Hz, token-bucket rate limit, heartbeat/reconnect keeping id, host-owned NPCs with host migration. (yashpxl/tokyo-drift:README.md, server.js)
- **Single-file deliverable builds** (offline HTML, hash-checked embedded audio, release gate script). (Xzhisan/volt-4wd:CONTRIBUTING.md, ZellZZZZ/cold-smoke-racer:README.md, n201n/fayfa-rush:AGENTS.md)
- **AGENTS.md as the agent handoff**: table "change X -> start in file Y", commands, invariants (keep 120 Hz step, Arabic first). Seen in 3+ repos; it is what let multi-session builds stay coherent. (n201n/fayfa-rush:AGENTS.md, baotrongnh/cih-hospital-lucky-race:AGENTS.md, ololo-dev/apex-lap-gemini-4-carbon-blender:AGENTS.md)
- **Flow-field AI for open-world chase**: BFS distance field over drivable tiles toward target tile, cached 0.6 s and shared across chasers, 3-step lookahead, no diagonal corner cutting. Cheap enough for 12 hunters. (yashpxl/tokyo-drift:src/game/ai.js)

## Systems and numbers worth copying
- Parts economy: 5 lines (engine, thrusters, armor, boost, nanites) x 10 marks; price = mult*(900+300k+230k^2) rounded to 100, mark bonus +0.4 stat each; stock gated by circuits entered or 1 mark per 4 wins; prizes 5000/3000/1500/250 times track purse (x2.5 to x3 on late tracks); maxed lines pay 6000 cash instead of a part. Quadratic price against linear bonus produces a natural diminishing-returns curve. (Lpierzina/SpaceWastelandRacer:src/data/parts.ts, src/data/prizes.ts, src/game/economy.ts)
- Salvage pod = 60 credits against a 5000 first prize: pickups are flavour, not the economy. (Lpierzina/SpaceWastelandRacer:src/data/prizes.ts)
- Car archetypes as 6-number rows (hp, top, accel, grip, turn, mass) with classes sport/muscle/heavy/tank: sport 90-100 hp, top 284-300; heavy 130-155 hp, top 246-270; tank 220 hp, top 205, grip 9. Clear trade space, readable in one table. (yashpxl/tokyo-drift:src/config.js)
- Combat kit: MG 3.6 dmg at 11/s with 60-round mag; rocket 55 dmg + 46 splash; heavy 140 dmg + 78 splash at 0.5/s; energy 100 regenerating 14/s; respawn 3.5 s; XP 100/kill, 400/level; shield pickup 6 s, wrench +50% HP; 10-minute rounds. (yashpxl/tokyo-drift:src/config.js, README.md)
- Handling constants: speed-sensitive steering lock lerp(0.55 -> 0.095 over 0-37 m/s), side grip 13.6 gravel vs 7.8 off-line, handbrake drops grip to 2.25 and raises yaw cap; surface factor 0.62 off-road. (windowod/northline-rally:scripts/rally_car.gd)
- Time-trial sim: 60 m/s road cap, 75 m/s boost (3 s burn, 10 s recharge), 20 m/s off-road limit unaffected by boost; 3-lap 4-car race with ~10% rival pace spread and player on 4th grid slot. (ololo-dev/apex-lap-gemini-4-carbon-blender:AGENTS.md)
- Missed gate costs +2 s and the gate opening is a tunable fraction of drivable corridor width (0.60 felt too narrow, 0.80 fixed it). Parameterize gate width, do not hardcode. (ZellZZZZ/cold-smoke-racer:docs/GATE-WIDTH-2026-12-13.md)
- Accessibility knobs worth shipping: race speed 0.8/0.9/1.0, steering assist, corner calls, camera shake, vibration, difficulty easy/normal/hard. (Lpierzina/SpaceWastelandRacer:src/core/save.ts)

## Pitfalls seen
- **Hollow "racing" repos**: an event raffle, a launcher README, and a verbatim rehost of a third-party deployed game all landed in the genre. Rehosts carry licensing risk and zero authored systems. (baotrongnh/cih-hospital-lucky-race:AGENTS.md, SunWayGamesDEV/Pet-Racer-Community-Launcher:README.md, nawaf-al-hussain/RacingGame:README.md)
- **Wasteland theme without wasteland systems**: almost no repo has destructible cars, ramming damage models, environmental hazards or fuel scarcity. Where "damage" exists it is a cosmetic wing/floor model (F1) or hp bars in a top-down shooter. Space racer is the only one with hull, ramming and nanite repair. (sahil9024ai/lights-out:README.md, yashpxl/tokyo-drift:src/config.js, Lpierzina/SpaceWastelandRacer:src/data/parts.ts)
- **No track readability at speed**: no boundary markers, gates or corner hints plus heavy depth-of-field blur made a snow racer unreadable; the repo's own review lists this as top weakness. Fix with pace notes, gates, curbs. (ZellZZZZ/cold-smoke-racer:docs/REVIEW-2026-12-09.md, windowod/northline-rally:docs/pace-notes.md)
- **Competing generators/stale code left in**: three track-segment selectors running at once, old shuffle still consuming the RNG stream, hand-set minimums overriding scaled difficulty, hardcoded jump positions that break on a new seed. Seeded determinism silently broken by dead code. (ZellZZZZ/cold-smoke-racer:docs/REVIEW-2026-12-09.md)
- **Scope sprawl over depth**: 45 versions in a week, 27 routes and 15 cars with a database, worker and weather, versus a one-stage rally with half its README as roadmap. Breadth ships first; per-mode balance is unverifiable. (rajarshichakraborti/blr-highway-rush:CHANGELOG.md, windowod/northline-rally:README.md)
- **Showcase passes for a game**: free-roam car viewer with licensed models and no race, objective or economy. Credit file is good hygiene but the loop is missing. (VigneshMC-creator/apex-rush:README.md, public/credits.txt)
- **Real-world IP and unsigned binaries**: real F1 teams/drivers and a committed 71 MB Windows installer. Flag both for review before distribution. (sahil9024ai/lights-out:README.md, download/)
- **Single-stage content**: one track, local-only records, no ghost yet; replay value near zero until the roadmap lands. (windowod/northline-rally:README.md)
- **Light rubber banding hides until you read the numbers**: if a generated game claims "AI as designed" but has no difficulty tuning table, the AI is probably one constant. Space racer is the exception. (Lpierzina/SpaceWastelandRacer:src/game/difficulty.ts)

## What Poof should do for this genre
1. When asked for a wasteland racer, require at least four combat/survival verbs beyond steering (ram, boost, hazard, repair or ability) and a vehicle-damage model with a consequence; reject a plan that is only lap timing in a dusty skin.
2. Generate vehicle archetypes as one data table (hp, top speed, accel, grip, turn, mass, ability) and have a validator confirm no archetype dominates (e.g. top speed vs hp trade monotone).
3. Put economy parameters in one file and run a simulated-campaign check: price curve vs prize curve must let a player afford the next mark in a bounded number of races; emit warnings otherwise. Use the quadratic-price/linear-bonus shape as default.
4. Keep the sim core pure and seeded (fixed step, no render imports) and always emit a headless CLI that runs a full race and prints JSON; add a test that the AI finishes in a plausible time and one that the same seed gives the same result.
5. Add AI rubber band as a small bounded constant (about +/-6%) plus a difficulty table that scales rivals, never the player; log it in the design doc so reviewers can find it.
6. Every track needs set-piece hazards authored per track, a risk-reward route choice, and readability aids (pace notes derived from centreline, gates, corner calls). Generate pace notes from geometry instead of hand writing.
7. Hollow-repo guard: before accepting "done", check that at least N tracks, one win/lose loop, one save round trip and one passing sim test exist; README-only or rehost output fails.
8. Run a bot that plays every route/fork combination and asserts timing bounds, as volt-4wd does, so shortcuts cannot be strictly dominant or broken.

## Registry leads
- When generating a game with tunable difficulty, scale only the opponents (pace and skill) and keep the player's stats fixed, because it keeps results comparable across difficulty settings and makes the balance table inspectable. Confidence: medium.
- When a procedural generator is replaced or extended, delete the old selector rather than leaving it running, because a leftover consumer of the shared RNG stream silently changes every seed's output. Confidence: medium.
- When a number gates player experience (gate width, grip, price), derive it from a named fraction of a measured quantity and name the constant, because the owner reported "too narrow" and the fix was a single constant (0.60 to 0.80) only findable because it was named. Confidence: low.
