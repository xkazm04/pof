# Battle chess - field playbook
> Mined 2026-12-17 from 11 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

Note: the genre label catches three different things: (a) classic "Battle Chess" (chess plus animated capture fights), (b) chess crossed with RPG/tactics (stats, HP, fights on capture), (c) plain chess clones and chess tools. Only (a) and (b) are on-genre; (c) is mostly noise.

## Sample
| repo | stack | verdict | what it is |
|---|---|---|---|
| s41r4j/Chess | TS, Vite, chess.js, Stockfish 18, PeerJS, Node ws | solid | Battle Chess homage: every capture plays a scripted 2-actor duel, 5 themed armies, hot seat/AI/online, tests |
| gkinteractiveint-stack/Chess_RPG_OFC | JS (no build), chess.js, Capacitor/Android, Firebase | solid | Pluggable rule variants (classic, RPG fights on capture, card "Clashing", fog, giant, bombing, TPS), P2P host-authoritative rooms, 16 test scripts |
| AkiMoo/ChineseChessBattleChessThreeKingdom | C# Unity + headless .NET sim harness, long Chinese design docs | solid (design) / partial (game) | Xiangqi x Fire Emblem tactics x Three Kingdoms; single rules-of-record doc, stat model, rule regression runner |
| schmidorga-coder/us-vs-iran-chess | one 27 MB offline HTML, three.js, Blender-authored glTF, Stockfish 10 | solid but sprawling | 3D voxel chess with commanders, campaign, 4-player engine, editor, mods; 100+ per-release Playwright tests |
| DannyPhu123/battle-chess-3d-web | single 1.7 MB index.html + 156 pre-rendered mp4/vdat capture clips | partial | Classic Battle Chess clone; one mp4 per (attacker, victim) pair |
| FreeGamePlant/Chess-RPG | JS modules, three.js via CDN | partial | Joker Pawn exploration world + bespoke boss fights played as chess; README admits prototype |
| bastian0z/Knightlight | Node server, Postgres, ws, web-push, 2.9 MB index.html | solid but off-genre | Full online chess platform (accounts, clubs, anti-cheat); no battle layer |
| boxcartony/chess-variants | static site, ffish/Fairy-Stockfish wasm, three.js, Python judge | solid but off-genre | Variant catalogue and play site built by an AI art loop with automated gates |
| markiloo/ChessGameAnalyzer | React/TS, Stockfish wasm, Vitest + Playwright | solid but off-genre | PGN review and puzzle generator |
| AA-five-brothers/Chess-game- | Kotlin/Android, Firebase | partial, off-genre | Chess app with own alpha-beta AI, coach, online arena |
| codeonexain/Chess-Game | C++ raylib | partial, off-genre | Plain local chess GUI |

Counts: 11 read; solid 4 on-genre-or-adjacent (+3 solid off-genre), partial 4, hollow 0.

## Design patterns that recur
- Capture is the spectacle: the one beat that differs from chess is what happens when a piece takes another. Two repos build the whole identity on it: a scripted duel per ordered pair (6x6 = 36 per army/theme) and pre-rendered per-pair clips. (s41r4j/Chess:src/duels.ts, DannyPhu123/battle-chess-3d-web:assets/cap/)
- Duel is a score, not a simulation: each pair is title + finishing exit + 3-7 named beats from a small vocabulary (bow, parry, hex, slam...), the last beat delivers the hit. Cheap to author, readable, and funny. (s41r4j/Chess:src/duels.ts, docs/matrix.md)
- Skippable always: the board result is already decided by chess rules; the animation is theater. Space/Skip jumps to the final position, tapping your own piece during a fight skips, and the computer waits while you review. (s41r4j/Chess:README.md, docs/production.md "king defeat is theatrical only")
- RPG layer on capture: a capture becomes an opt-in or automatic fight with HP/ATK/speed per piece type, damage carries over to survivors, king death ends the game. Defender may spend a limited "counter" resource to contest a capture (starts 1, +1 per 3 attempted captures). (gkinteractiveint-stack/Chess_RPG_OFC:js/regras/rpg.js, rpgDados.js)
- Tactics-chess hybrids rebuild the rules around action economy, not piece count: 3 steps per side per turn, each piece acts once, move and attack separate, no infinite range, guaranteed-kill may take the square. (AkiMoo/ChineseChessBattleChessThreeKingdom:Docs/规则总纲.md R1-R6)
- Rarely-won reason to restrict range: unlimited range makes position irrelevant, so rooks get move-4 but reach-1; only the bishop-analogue keeps long range as a back-line support exception, documented with its reason. (AkiMoo/...:UnityProject/Assets/Scripts/Whitebox/Battle/AttackCalculator.cs)
- Chess is a hosted rules interface: variants plug in behind one interface and registry; the shell never imports a variant directly. (gkinteractiveint-stack/Chess_RPG_OFC:js/regras/index.js, interface.js)
- Camera/readability controls matter in 3D chess: cycle near side / opponent / overhead, hold-to-peek, premoves, arrows, board-only view. (s41r4j/Chess:README.md)

## Software architecture patterns
- Delegate legality to a proven library (chess.js, Fairy-Stockfish via ffish) and keep game-specific rules as a thin layer on top; AI-written bespoke move generators appear only in off-genre repos. (s41r4j/Chess:package.json, gkinteractiveint-stack/Chess_RPG_OFC:js/regras/rpg.js, boxcartony/chess-variants:CLAUDE.md "kit")
- Immutable, fully serializable state that travels whole over the network; the RNG seed is part of the state so host and replicas compute identical damage (mulberry32). Because pieces die outside chess rules, state stores the current FEN plus per-piece HP, not a move list; triple repetition is knowingly dropped. (gkinteractiveint-stack/Chess_RPG_OFC:js/regras/rpg.js)
- Content-as-data, rules-in-code: unit stat sheets/powers in one data file ("to balance, edit only this file"), duel scores in one table, variants in one JSON. (gkinteractiveint-stack/Chess_RPG_OFC:js/regras/rpgDados.js, s41r4j/Chess:src/duels.ts, boxcartony/chess-variants:data/variants.json)
- A single rules-of-record document with numbered rules (R1, C2...), "when code and doc disagree, doc wins", change log with the why. (AkiMoo/...:Docs/规则总纲.md)
- Headless rule regression decoupled from the engine: Unity-free .NET projects (SimTest/RuleCheck, CampaignCheck) stub UnityEngine and run the real GameManager, asserting named rules (e.g. a specific character skill, star-up cost). (AkiMoo/...:SimTest/RuleCheck/Program.cs)
- Search in a worker, UI never blocks: Stockfish/own engines run in web workers; classic engine per-level strength via depth. (s41r4j/Chess:src/think.worker.ts, markiloo/ChessGameAnalyzer:public/engine/, schmidorga-coder/us-vs-iran-chess:src/fourworker.js)
- Tests worth copying: pure-rules node:test for coordinate round-trips in every orientation, en passant/castling/promotion/draw conditions; a browser smoke with debug hooks (window.__dbg.state(), screen coordinates of squares) so Playwright clicks real squares. (s41r4j/Chess:tests/game.test.ts, schmidorga-coder/us-vs-iran-chess:test-game.mjs)
- Online: either P2P with copy/paste or host-authoritative room (PeerJS/WebRTC) or a small ws relay; client replays the same score from its own queue so animation need not be synced. (s41r4j/Chess:src/peer.ts, docs/production.md, gkinteractiveint-stack/Chess_RPG_OFC:js/rede/transportePeer.js)
- Offline single-file builds for demos (inline everything, one HTML); costs: multi-MB repo files and un-reviewable diffs. (s41r4j/Chess:CHESS.html, schmidorga-coder/us-vs-iran-chess:game.html)

## Systems and numbers worth copying
- RPG sheet by piece (hp/atk/speed): P 40/10/4, N 60/14/9, B 55/12/7, R 85/15/3, Q 100/18/8, K 120/13/5; damage +-15%, crit x1.5; one power per battle; confrontation 1v1 up to 3v3 with adjacent allies; king excluded from helpers by default. Turn order by speed. (gkinteractiveint-stack/Chess_RPG_OFC:js/regras/rpgDados.js, rpg.js)
- Stat-scale rule: express balance as "hits to kill", not raw HP; Lv1 base is 1 ATK / 1 HP everywhere so every fight is one hit and growth curves open the gap (HP grows faster than ATK: 2 hits around Lv10, 3 around Lv20). (AkiMoo/...:Battle/StatModel.cs)
- Board scaled to unit count: 7x8 for few-piece roguelike fights instead of 9x10. (AkiMoo/...:GDD.md 2.1)
- Action economy: 3 action points per turn, +2 resource regen; combat 3-8 minutes, run 60-90 minutes. (AkiMoo/...:GDD.md 1.2, 2.2)
- Threat radius = move + reach table kept in comment form for review: rook 4+1, cannon 4+3 (needs screen), bishop 2+unlimited diagonal. Make it a data table the validator can diff. (AkiMoo/...:Battle/AttackCalculator.cs)
- Cards mode ("Clashing"): king 3 HP, hand 3, energy +2/round cap 10, hand cap 6, secret simultaneous planning then deterministic resolve in fixed phases. (gkinteractiveint-stack/Chess_RPG_OFC:js/regras/clashing.js)
- Duel matrix: 36 pairs per theme, 5 themes; king-defended duels exist only as exhibitions; each theme has a distinct special vocabulary (fire, bite, iai, emp). (s41r4j/Chess:docs/matrix.md, src/duels.ts)
- Analysis thresholds as named constants, depth fixed at 11, expected-score logistic scale 400cp, loss bands 1/3/7/15 pp. (markiloo/ChessGameAnalyzer:src/analysis/thresholds.ts)
- Draw call budget stated as a measured number (about 260 per frame in 1v1, down from 900) via shared materials. (schmidorga-coder/us-vs-iran-chess:README.md)

## Pitfalls seen
- Off-genre drift: 4 of 11 repos are plain chess or chess tooling with no battle layer; "battle" in the prompt/name did not force the capture fight. (codeonexain/Chess-Game, AA-five-brothers/Chess-game-, markiloo/ChessGameAnalyzer, bastian0z/Knightlight)
- Asset-per-pair explosion: 156 mp4/vdat files for 36 pairs x 2 sides makes the repo heavy and un-iterable; one change to a fight means re-rendering. Prefer runtime-drawn scripted actors. (DannyPhu123/battle-chess-3d-web:assets/cap/ vs s41r4j/Chess:src/figures.ts)
- Scope sprawl in 3D showcase: 27 MB single file, 100+ test-gameNN scripts, a 10.0 roadmap with campaigns, globe, mod loader, voices; core chess + battle is buried and every release adds a new test script instead of consolidating. (schmidorga-coder/us-vs-iran-chess:ROADMAP-10.md, package.json)
- Prototype overstated: README states systems "not all connected" while the CHANGELOG lists them; boss fights are hand-coded one file per encounter (blackPawn..., whitePawnGang...) with a 1600-line arena view, so nothing generalizes. (FreeGamePlant/Chess-RPG:README.md, CHANGELOG.md, modules/battle/)
- Design docs ahead of code: very long GDD/implementation reports exist but only whitebox exists; docs themselves note the rules were retuned after numbers made every fight a one-hit kill. (AkiMoo/...:GDD.md, Battle/StatModel.cs header)
- RPG-on-chess breaks chess guarantees: removing a piece outside chess rules loses move-list reconstruction, repetition rules, and may leave the king "exposed" after a fight; needs explicit regicide and exposure rules. (gkinteractiveint-stack/Chess_RPG_OFC:js/regras/rpg.js header)
- Binary artifacts and keys hygiene: signed APK/AAB committed in four places, plus Firestore rules and `.env.example` in repo; CDN-imported three.js with cache-busting query strings in module paths. (AA-five-brothers/Chess-game-:app/, FreeGamePlant/Chess-RPG:modules/battle/battleSystem.js)
- Third-party IP/provenance: homage to a commercial game with unlicensed sprites; the only clean repo wrote its own provenance note and generated art in code. (s41r4j/Chess:docs/production.md)

## What Poof should do for this genre
- Classify the intent first: "capture fight spectacle" (theater over legal chess), "RPG chess" (stat fights change outcomes), or "tactics hybrid" (new rules). Different pipelines; do not default to plain chess.
- Always delegate legality, check, mate, draws, PGN/FEN to chess.js (or Fairy-Stockfish for variants); generate only the battle layer. Add a perft-style or fixed-FEN test for castling, en passant, promotion before building anything else.
- Generate capture animation as a table of ordered (attacker, victim) scores from a small beat vocabulary; require full 6x6 coverage per army, a validator that no pair is missing, a skip button, and an assertion that animation never alters board state.
- If fights decide captures, put every stat, power and rule constant in one data file, make state immutable and serializable including the RNG seed, and record regicide/exposure/repetition rules explicitly. Require a headless test that two replicas reach identical results from the same seed.
- State balance in "hits to kill" and provide a sim that prints a hit-count matrix per attacker/defender pair; fail if most pairs are one-hit unless it is deliberate.
- Keep a numbered rules-of-record document and have the validator reference rule ids from tests, so doc and code drift is detectable.
- Run the engine in a worker with level-by-depth AI, and add a click-the-real-square browser smoke with a debug hook; cap asset volume (no per-pair video) and keep single-file bundles optional.
- Ship a scope gate: one board, one army, 36 duels, AI + hot seat first; campaigns, online, mod loaders only after the core loop passes tests.

## Registry leads
- When a hybrid game changes state outside the base ruleset (pieces die in fights), store the full current position plus per-entity state instead of a move list, because replay-from-moves silently stops being valid. Confidence: medium.
- When animation is theater over a decided result, make it skippable and assert it cannot mutate game state, because players replay the same capture hundreds of times. Confidence: medium.
- When balance numbers collapse (everything one-hit), express stats as hits-to-kill and print a pairwise matrix in the test, because raw HP and ATK hide the fact that the dimension is dead. Confidence: medium.
