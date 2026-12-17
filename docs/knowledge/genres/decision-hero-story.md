# Dispatch-style decision hero story game - field playbook
> Mined 2026-12-17 from 12 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

Caveat on the sample: the search term pulled in "visual novel" repos, not Dispatch-style (episodic, hero-management, timed-decision) games. Nothing here is a true Dispatch clone. The nearest cousins are branching VNs with a stat layer. Findings are about the decision-driven narrative core, not about hero dispatch.

## Sample

| repo | stack | verdict | one-line what it is |
|---|---|---|---|
| AleonSC/Visual-Novel | Unity C# | solid | "Night Shift": reusable VN core + one compiled-from-text story, closeness stat, 3 endings |
| Jeburek42/HEART_STEAM_CITY | vanilla JS, vendored "vn-vertical-engine" | solid | steampunk detective VN, 59-68 scenes, variables + countdown, 4 endings; student coursework |
| z9Studio/corsair-winds | Swift 6 / SwiftUI / SpriteKit | solid | maritime trade + 48-chapter branching campaign, 3-way alignment choices, 42 tests |
| jermy-alt/visual-novel | vanilla JS | solid | Indonesian dating-sim VN, 5 episodes, affection meter, true/bad endings |
| Zekai1-bit/Visual-Novel-Game_CrunchWeek | TyranoBuilder (.ks) | solid | 5-day crunch-week satire, stat variables route to 3 endings |
| ShuerGu/Poppy | vanilla JS | partial | hotspot-driven illustrated story, "flame" mood meter, data-driven scene table; art missing |
| jakejetset/Escape-The-Disaster | Python + Streamlit + Gemini | partial | 7-scene sinking-ship survival; health/inventory/dice; LLM only dresses text |
| RodsQueue/visual-novel | Godot 4 + Clyde addon | partial | one short .clyde dialog plus bare inventory/combat UI stubs; mostly third-party addon |
| 123456789qwaszx/VisualNovelTools_GIF | none (GIFs) | hollow | README + 4 demo GIFs of a Unity VN staging DSL tool; no source |
| LordShadow011/miku-teto-pppp-grub | shell | hollow (off-genre) | GRUB boot theme with VN-style art; not a game |
| XasterVN/RLVM-NX | C++ | hollow (off-genre) | Switch port of the RealLive VN interpreter; ships a prebuilt .nro, no original content |
| woods6205/ren-py-8 | README + filler Rust/PHP/sh | hollow | see Pitfalls: impersonation/lure repo, not a game |

Counts: 12 read; solid 5, partial 3, hollow 4.

## Design patterns that recur

- Single "relationship/trust" scalar drives branching and endings. A clamped 0-N number is changed by choices, gates later options, and picks one of 3 endings by threshold. Night Shift: closeness 0-10, endings at >=6 / >=3 / else, and one choice locked behind closeness >=3 (AleonSC/Visual-Novel:Assets/VisualNovel/Scripts/Core/Affinity.cs, Assets/VisualNovel/Story/NightShift.txt header). Dating sim uses affection 0-100 starting at 20 with game over at 0 (jermy-alt/visual-novel:engine.js `updateAffection`). Poppy uses flame 1-5 (ShuerGu/Poppy:game.js `setFlame`). Why it works: one visible number makes every choice legible and makes endings feel earned.
- Few meters plus a time/clock pressure beat. HEART_STEAM_CITY tracks `time` (48 or 60 hours, depending on whether you take companion Penny), per-NPC trust counters, and a boolean evidence flag, and prints "time left: {time} hours" in-scene (Jeburek42/HEART_STEAM_CITY:story.js scenes sc03-sc06). Crunch Week tracks `numnum`, `build`, `solidarity` across 5 days with threshold ifs in the finale (Zekai1-bit/Visual-Novel-Game_CrunchWeek:scenario/day5.ks). Pattern: a deadline plus 2-3 hidden counters is what makes a VN feel like a decision game rather than a reading list.
- The early choice that changes the rules, not just the text. Take-Penny vs leave-Penny sets both a flag and a different time budget (HEART_STEAM_CITY:story.js ~L157-170), and later scenes branch on the flag (`if penny == true`). Prefer this over cosmetic first choices.
- Trade-off choices (cost vs benefit) rather than right/wrong. Crunch Week offers "play with her ten minutes" (numnum +2, build -1) vs "lift her to bed" (build +1) (Zekai1-bit/...:scenario/day1.ks `*b1_play`/`*b1_bed`). Corsair Winds' three-way Crown/Merchant/Corsair choice gives a permanent economic perk once 2+ choices commit to a path (z9Studio/corsair-winds:Sources/CorsairWindsCore/Models/StoryModels.swift `perkSummary`, Systems/StoryEngine.swift L92-112).
- Memory of past choices echoed in the ending. Crunch Week's ending A rewrites a recap from stored beat strings (`f.beat2`, `f.beat3` -> "stopped everything to feed her") (Zekai1-bit/...:scenario/ending_a.ks L221-224). Cheap, high payoff: store a short human sentence per key choice, not only numbers.
- Episodic structure with unlock chain and per-episode true/bad ending ids: `requires: "ep1"`, `trueEndingId`, `gameOverScene` (jermy-alt/visual-novel:story.js EPISODES_DATA). Fits Dispatch-style episodic release.
- Interaction beyond "click next": Poppy requires N hotspot taps before "Next" appears and each tap gives a thought line (ShuerGu/Poppy:story.js `require`, `hotspots`). Notable single instance.
- Randomised choice order to defeat position bias: jermy-alt shuffles choice buttons each render (jermy-alt/visual-novel:engine.js `renderChoices`). Single instance; only valid if no choice is positionally labelled.

## Software architecture patterns

- Story as data, engine as a thin interpreter, strict separation. Four repos do this: a text script compiled to ScriptableObjects (AleonSC:Scripts/Editor/StoryScriptParser.cs, StoryCompiler.cs), a story DSL in `story.js` consumed by a generic engine (HEART_STEAM_CITY:docs/specs/spec-story.md, story.js), a JS object table of scenes (ShuerGu/Poppy:story.js, game.js), and Tyrano `.ks` scenario files (Zekai1-bit/...:scenario/). Corsair Winds keeps all chapters in `Sources/CorsairWindsCore/Data/StoryChapters*.swift` apart from engines.
- Line-per-node graph with labelled ids and stage commands. Each line holds speaker, expression, text, next, choices and stage commands (`@bg`, `@show`, `@ambient`); runner is a coroutine loop: run commands, present speaker, type text, wait for input or choice, resolve next (AleonSC:Scripts/Dialogue/DialogueRunner.cs). Pure staging lines skip the text wait.
- Save = {story id, current line id, stat values, stage snapshot}. Restores without replaying commands (AleonSC:Scripts/Save/SaveSystem.cs, DialogueRunner `LoadGame`). Its README warns renaming a label breaks saves - a real versioning hazard. HEART_STEAM_CITY handles this by fingerprinting the story text and validating scene/action index on load (HEART_STEAM_CITY:engine/autosave-payload.js `computeTextFingerprint`, `validate`, PAYLOAD_VERSION 3). Corsair Winds' loop mode autosaves "like Ironman" to prevent save-scum (docs/superpowers/specs/2026-12-12-compass-loop-design.md S4.1).
- Graph analysis tooling for narrative: HEART_STEAM_CITY ships a pure story-graph walker (outgoing targets through goto/if/choice) and story stats (engine/story-graph.js, engine/story-analysis.js) plus a "student-project-auditor" tool. Closest thing in the sample to an automated reachability check.
- Deterministic core + tests for the narrative layer: Corsair Winds asserts 8 chapters per captain, valid portrait keys for every beat, no unresolved `{PORT}` placeholders, 18 distinct epilogue honorifics, and plays all 6 captains x 3 alignments (z9Studio/corsair-winds:Tests/CorsairWindsCoreTests/StoryCampaignTests.swift). A seeded 48-week economy simulation checks no runaway wealth (BalanceSimulationTests.swift). CI also enforces a 250-line file cap (scripts/verify_limits.sh, .github/workflows/ci.yml). This is the strongest quality signal in the sample.
- Placeholder-first runtime art: all characters/backgrounds/audio generated at run time so the game runs with zero assets (AleonSC:Scripts/Util/PlaceholderArt.cs, ProceduralAudio.cs); HEART_STEAM_CITY ships transparent placeholder PNGs. Lets story logic be verified before art exists.
- LLM as garnish only: Escape-The-Disaster asks Gemini for 30-50 words of flavour with explicit constraints ("do not change health or inventory, do not introduce new choices, do not change the outcome") and falls back to canned text without a key (jakejetset/Escape-The-Disaster:game.py `generate_story`). Outcomes stay in deterministic code.
- Authoring spec written for AI: HEART_STEAM_CITY's `docs/specs/spec-story.md` is addressed to a chat model ("attach this file and describe the task"), with rules such as do not claim the script was run without verification and do not invent media paths. Reusable idea.

## Systems and numbers worth copying

- Night Shift: 10 nodes, 5 choice points, 3 endings, max reachable closeness 7, thresholds 6/3 documented in the story header so balance is auditable (AleonSC:Story/NightShift.txt L1-10). Choices carry `(+1)`/`(+0)` deltas inline: `* (+1) "text" -> target`.
- Countdown economy: 48 h with companion, 60 h without; each travel scene `time - 2`; HUD echoes remaining hours (HEART_STEAM_CITY:story.js). Gives a visible cost for every move.
- Affection model: start 20/100, deltas around +8/+9 for good, +3 for flattery, -15 for bad, game over at <=0 unless the target is an ending scene (jermy-alt/visual-novel:engine.js L467-470; story.js tally of `affection:` values). Asymmetric penalty (-15 vs +8/9) makes a bad pick matter without one miss ending the run.
- Alignment perks as multipliers once committed (>=2 choices): dues x0.75 / charter x1.10 (Crown); interest x1.15 / sell x1.03 (Merchant); bounty x1.15 / customs risk x0.80 (Corsair) (corsair-winds:StoryEngine.swift L92-112). Choices carry permanent mechanical weight, not only text.
- Time-loop meta progression: 96-week loop, events seeded identically each loop (market event 8%/port/week, 3 silver fleets per loop at least 12 weeks apart), only the player's knowledge persists (corsair-winds:docs/superpowers/specs/2026-12-12-compass-loop-design.md S4.2). A fit for "learn the city's schedule" decision games.
- Survival: 50 HP, d6 final roll where 4-6 escapes (Escape-The-Disaster:README.md, game.py). Simple but the coin-flip finale undercuts earlier choices.
- Typewriter pacing: punctuation adds short pauses; a click while typing completes the line; other speakers dimmed (AleonSC:README.md, Scripts/UI/TypewriterText.cs).

## Pitfalls seen

- Reachability and dead choices unverified. Poppy's meal scene has two options both setting `eat: "No"` and a third "Yes"; the first two are mechanically identical (ShuerGu/Poppy:story.js scene `eat`). Choices whose consequences collapse make agency illusory.
- Cosmetic-only choices: most branches reconverge (`n01_quiet` and `n01_jinx` both `-> n02_go_out`); only the scalar differs. Acceptable when the scalar matters, but several repos have no scalar read at all before the ending (Poppy sets answers; usage past the endings unverified).
- Content incomplete behind a finished shell: Poppy ships with "DRAFT thoughts... placeholders" and missing images/sounds (story.js header, sounds/README.txt); HEART_STEAM_CITY ends with "replace the transparent placeholders". Episode 6 of the dating sim is `available:false` (jermy-alt:story.js).
- Third-party engine masquerading as the project: HEART_STEAM_CITY is ~29k lines of vendored engine for a ~1.9k-line story; RodsQueue is mostly the Clyde addon plus ~200 lines of glue and a stub combat/inventory UI (RodsQueue/visual-novel:scripts/combat_ui.gd, dialog/dialog1.clyde). Judge by the game-specific lines.
- Save fragility when ids are renamed (AleonSC README). Without a content fingerprint, edits silently invalidate saves.
- Randomness at the climax: d6 escape roll in Escape-The-Disaster decides the ending irrespective of accumulated choices.
- Hardcoded ending tallies in prose: Night Shift's "max reachable closeness 7" is documentation only; nothing recomputes it from the graph if choices change (AleonSC:NightShift.txt header). Same for "59 scenes, four endings" in HEART_STEAM_CITY's about text.
- Content-safety plumbing needed for user-supplied names: the dating sim carries a 113-line profanity/leetspeak name filter (jermy-alt/visual-novel:namefilter.js). Absent elsewhere.
- Impersonation / lure repos pollute the genre: woods6205/ren-py-8 presents itself as the official Ren'Py with badges, fabricated release history and a "Deploy on Windows" button linking to an external page; the Rust/PHP/sh files are generic filler pointing at `.example` endpoints and contain no game or engine (woods6205/ren-py-8:README.md, files/telemetry.rs, files/updater.rs, tools/install.sh). Never run or recommend such repos.
- Tool repos are not games: GIF-only and boot-theme repos matched the genre by keyword (123456789qwaszx/VisualNovelTools_GIF:README.md; LordShadow011/miku-teto-pppp-grub:README.md).

## What Poof should do for this genre

- Generate the story as a text/DSL source plus a compiler/validator, not as hand-written engine code: label, speaker, text, choices with explicit stat deltas and targets, and ending thresholds in the header. Then derive the graph.
- Ship a graph validator as an acceptance gate: every scene reachable, every choice target exists, no two choices in one menu with identical effect and target, every ending reachable by at least one path, and the stat range actually reaches each ending threshold (recompute max/min reachable, do not trust prose).
- Require at least one mechanic-changing early choice (budget, companion, unlock) and a visible pressure meter (clock, trust, funds) with a HUD readout; reject stories whose only state is cosmetic.
- Store a one-sentence "beat memory" per major choice and require the ending/epilogue to echo at least N of them (Crunch Week pattern).
- Save {storyId, sceneId, vars, content fingerprint}; on load, reject or migrate when the fingerprint differs rather than loading a stale id.
- Keep LLM prose strictly decorative: deterministic outcomes, constraint prompt (no state change, no new choices), canned fallback when no key, as in Escape-The-Disaster.
- Make placeholder art/audio generation part of the pipeline so the playable loop is verified before real assets; fail the "ship" gate if any story reference points at a missing asset key (Corsair Winds' `ArtCatalog.hasArt` test pattern).
- For Dispatch-like episodes, use an episode table with `requires`, `trueEnding`, `failScene`, and a seeded, deterministic world so replays differ only by player knowledge and choices; add a simulation test that auto-plays randomly and by greedy policy and reports the ending distribution.
- Exclude user-supplied-name or free text paths from prompts unless filtered; reuse a filter list like jermy-alt's.

## Registry leads

- When a branching story has numeric endings, recompute the min/max reachable score from the choice graph in a validator, because prose claims like "max reachable 7" drift as soon as a choice is edited (AleonSC:NightShift.txt; corsair-winds:StoryCampaignTests.swift). Confidence: medium.
- When persisting a save that points at content ids, store a fingerprint of the content version and check it at load, because renamed labels otherwise silently break saves (HEART_STEAM_CITY:engine/autosave-payload.js vs AleonSC README warning). Confidence: high.
- When an LLM contributes narrative text to a deterministic game, give it outcome-immutable constraints and a canned fallback, because the game must stay playable and fair without the model (Escape-The-Disaster:game.py). Confidence: medium.
