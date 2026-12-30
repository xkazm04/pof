# Floor first: the next scope of Poof

**Status: accepted by the owner 2026-12-23 (decisions in the last section). Waves 0-4, section C and the records of any game (decision 5) landed the same day; section B is next. Of wave 5 the 16 tables of `db.ts` are done (2026-12-25); the two `reference_*` tables wait.**
It follows the owner's direction of 2026-12-23: a Claude Code agent works in Blender and Unreal by itself, so Poof stops
connecting to them, and becomes the layer that gathers facts about a game and the place where a person manages it.
It replaces Track C of [pipelines-descope-plan.md](pipelines-descope-plan.md); that plan's method and its record
of A0-B4 stay valid.

## What Poof is after this

| Poof does | Poof no longer does |
|---|---|
| **Reads** a game: its files, its git history, the evidence its tools leave on disk | drives an engine or Blender, or posts anything into a game's code |
| **Takes** what agents report, with who said it and what proves it | generates images, meshes, animations or C++ |
| **Shows** it on the Floor Plan | runs builds, engine tests or production pipelines |
| **Asks** the owner in the Hall, and hands the answer to the agent | grades pipeline steps |

One rule replaces the graders that go: **the agent that made a thing does not mark it proven.** Proven needs a file Poof can read
(a test report, a log, a capture) from a commit Poof can name.

## Measured (5e4b063e7, import graph of `scripts/deletion-boundary.mjs`)

Kept roots: `components/floor`, `/api/games/**`, `/sim`, `/story`, the council, audio files.

| | Today | After | Leaves |
|---|---|---|---|
| App code (`src/`, no tests) | 2,277 files, 333,000 lines | about 810 files, 86,000 lines | 74 % of the lines |
| API routes | 263 | 77 | 186 |
| pof-mcp tools | 86 | 27 | 59 |
| Test files that test only removed code | | | 1,532 of 2,178 (243 more need an edit) |

These are upper bounds: 37 old modules are still imported by 55 kept files, and the part of them that is needed moves first (wave 0).

**A registered game loses nothing it shows, as far as the code tells.** Its manifest names no catalogs (`REGISTERED_GAME_SHAPE`), so every catalog reader
answers empty for it. Only the built-in samples `pof` and `gtai` use them. Exceptions, all handled in wave 0: the model spend room
(`llmCostCollection`), the quest ledger of a game that shares the `gtai` folder, two menu helpers from `layout-lab`, and the thought runner's
imports from `lib/studio`.

**Not measured: real usage.** The database on this computer was last written on 2026-10-22 and has no Floor Plan tables. Check
the rows of the real games on the machine that holds them before wave 5.

## Landed (waves 0-4 and C, 2026-12-23)

| | Before (`a39914c82`) | After |
|---|---|---|
| App code (`src/`, no tests) | 2,372 files, 339,000 lines | 887 files, 87,000 lines (-74 %) |
| API routes | 263 | 67 |
| pof-mcp tools | 86 | 24 |
| Test files | 2,142 | 393 |
| Contexts in the map | 180 | 36 (24 of the app, 12 of the separate subprojects) |

The second column includes what followed the owner's answers of the same day (decisions 4 to 6): the `/zelda` loop went, the records of any game came.

| Wave | Commits |
|---|---|
| 0 | `8b997e06a` to `b28a4d3d8` |
| 1 | `ec11f64af` |
| 2 | `8e74e11ed` |
| 3 | `7a2a580bc` |
| 4 | `96e7088aa`, then what it left without a caller: `b3b9c6d6a`, `578602283`, `f5e1f2570`, `614aae646`, `c1b7af15a` |
| C | `ac1c889b2` |
| B3, first slice | `ade41beca`, `1d900efc6` |
| B3, second slice (2026-12-28): the checks a game runs on itself, in the room Tech | `src/lib/floor/read/ownChecks.ts` |
| Decisions 4 and 6 | `819079013` |
| Decision 5 | `17406e8b9`, `3e7f598c8`, `1dcf1fede` |
| B1 | `acfb1f877`, `0754fb454` |

**What is different from the plan**

- **`pof` stays as a small unlisted sample** of the older catalog records and the reviews of the old judge. A real game does not use them: it keeps its own
  records ([project-status.md](project-status.md), "The game's own records").
- **`GlbViewer` went in wave 1**, although the plan kept it. B1 did not take it back: its viewer is new (`src/components/floor/media/model/`) and uses `three` alone, so `@react-three/fiber` and `drei` left with it (45 packages).
- **The Night room went.** No page takes the owner's verdict on a night's results. The `/gta` skill asks in the chat and writes `verdicts.json`
  itself. These answers belong in the Hall: part of B2.
- **`whereItStands.ts` stays** without a page. It is a reader B3 starts from; `evidence/readEvidence.ts` has reached the
  room Tech. The `build-health` route and `godot/buildHealth.ts` stayed with them until 2026-12-25, when they went as unused code.
- **No table was dropped in these waves.** The 16 tables that `db.ts` created had no reader and no writer left; they went on 2026-12-25 (wave 5).

**Measured on two games** with `node scripts/floor/walk.mjs <game>`, which opens every page at 1440 and 390 px and writes nothing:

- `rtai`, on which no agent has reported: the plan showed 0 rooms, now 5, three of them with facts Poof read itself. Its 8 waiting things are all voices, and
  none can be answered in the Hall; the Hall sends the owner to `/voice`.
- A throwaway game reported through the agent routes: 12 rooms, and each of the first 20 waiting things can be answered in the Hall.
- No page of either game has a console error, text wider than the screen, or an accessibility fault.

**Found, then fixed (2026-12-24).** On Windows, a council seat cancelled in the moment its process starts could survive: `taskkill /T`
lists the tree before it ends it. `killTree` in `standard/packages/bridge/src/providers/spawn.ts` now looks for the children of every process
it ended, until none is left.

## A. Clean-up, in waves

Each wave is one island: boundary report, delete, full gate, a browser walk of the Floor Plan with a registered game, one commit
series. Undo is the revert. Tag `before-floor-first` before wave 1. Documents and skills that teach the removed part go in the same wave.

| Wave | What goes | Size | Agent tools |
|---|---|---|---|
| **0. Move what stays** | nothing; the needed parts of old modules get a new home, the Floor Plan becomes the start page, Voice and Art get their own pages | 55 files edited | |
| **1. Production line** | catalogs, pipelines, Production, Studio's lab page, `/status`, judges, the built-in `pof` sample and the catalogs of `gtai` | 690 files, 108,000 lines, plus 94 small helpers, 11,000 lines | `pipeline` 12 |
| **2. Old tools** | the module registry and its prompts, harness, evaluator, simulators, game director, `/experiment` | 288 files, 66,000 lines | `harness` 8, `sims` 7, `design` 10 |
| **3. Asset production** | the Blender connection, image, mesh, rig, animation and texture generation, `/3d`. `GlbViewer` stays (B1) | 248 files, 36,000 lines | `assets` 6 |
| **4. Engine connection** | the Unreal bridge and Bridge Doctor, builds, packaging and nightly builds, engine test runner, Blueprint transpiler, crash analyzer, live experiments, the jobs in `instrumentation.ts` (the thought restart scan stays) | 148 files, 26,000 lines | `ue` 16 |
| **5. Data** | tables without a reader: export to `~/.pof/archive/` first, then drop. Done 2026-12-25 for the 16 tables of `db.ts` (`src/lib/retired-tables.ts`). Not done: `reference_ingest_runs` and `reference_wrappers`, which holds 1,983 Diablo research rows | | |

The order is consumers first: the production line calls the other three, so it goes before them and every step still builds.

Wave 1 follows decision 1, which lifts two decisions of 2026-12-19 (the lab retires after the thoughts test; `/status`
is frozen for its redesign), and ends the loops built on the pipelines: `readiness-loop`, `gap-loop`, `green-loop`, `craft-loop`, `personal-loop`, `diablo`.

**The thoughts test could not happen.** The page to send and review a thought was deleted with the old Floor Plan (`c7f5cd764`, 2026-12-21),
so Track C waits for something nobody can do.

### What stays, found while moving it (2026-12-23)

- **Voice and Art are pages now** (`/voice`, `/art`), with doors in the rooms of the Floor Plan (owner, 2026-12-19: they fold into it).
  Combat is `/sim`, the story map is `/story` (since 2026-12-25 both are places of the Floor Plan: `at=combat-lab`, `at=story-map`).
- **`gtai` stays as settings** (where its voices, art, nights, combat lab and quests are). Only its production catalogs go.
- **Quest contracts** (`lib/games/quests`) stay: `/gta --quest` sends them.
- **Scripts that run without Poof stay**, because they are an agent's own tools: Blender and mesh scripts (`scripts/visual-gen`), the film kit
  (`scripts/showcase-build`), Unreal probes (`shots`), and the Unreal plugin (`ue/PoFToolset`). Scripts that import removed code or call a removed route go.
- **Concept art** for `/gta` is `scripts/visual-gen/pof_leonardo.mjs`, not a route of Poof.
- **Unreal know-how** that lived in prompt code is written down first: [pitfalls](../knowledge/ue5/pitfalls.md), [review checks](../knowledge/ue5/review-checks.md).
- **No table is dropped before wave 5**, so an older Poof can still read its database.

## B. Floor Plan features, in order

| # | Feature | Gap it closes (checked in the code) | Size |
|---|---|---|---|
| **B1** (done) | **See 3D and video.** `.glb` and `.mp4` on a record, with turntable and compare | A `.glb` had no media type and a video was dropped. `.blend` and `.uasset` cannot be drawn, so the agent keeps a preview in Poof's folder ([project-status.md](project-status.md), "What Poof can show of a file"). Not done: a 3D model among the variants of a Studio question in the Hall | M |
| **B2** | **Direct and review from the Hall.** Send a thought, see its parts, approve, send back, resume | routes and store exist, no component calls them; the Hall says "This cannot be answered from the Hall yet" (`hall/reply.ts:105`). Port from `f0c1cc1ad`. First step, a bug: the Hall reads `recipe.parts`, the server sends `parts` beside it | XL, in four parts |
| **B3** | **Poof reads the game itself.** Engine and version, new and changed files, commits, test reports, build size; a drafted `pof.game.json` | all seven kinds of facts are typed in by an agent. Test reports (`evidence/gameChecks.ts`), new and changed files and commits are read since 2026-12-28: see "B3, what changed" below. One reader exists and never reaches the Floor Plan (`whereItStands.ts`) | L |
| **B4** | **Is it still true?** Keep hash and commit with each asset and check; mark what changed since | first slice landed: see "B4, the first slice" below | M |
| **B5** | **Time and trend.** Launch date, milestones, earlier values of a metric, licences | stored, and no page reads them | M |
| **B6** | **A small agent surface.** One brief (what is decided, what is next, what waits for the owner) and one report (what I made, with its files), beside the calls that exist | an agent assembles this from several reads and writes today | M |

**B4, the first slice (landed 2026-12-23).** A check and an asset keep the size, time, hash and commit of the file
they name; a read says `unchanged`, `changed`, `missing`, `too large to compare` or `not known`, apart from the
verdict, and a changed file under a passing check stops the decision reading as proven
([project-status.md](project-status.md) "Changed since it was checked"). With it: a failing check no longer hides
behind a passing one, and proven needs a file Poof can read. Since 2026-12-28 a record's part keeps the print of its
`proof` too, and a proof written again since stops it reading Done, on the plan as in the room. Not in it: the same for story
beats, coverage and inventory items and achievements, and a mark in the Hall.

**B3, what changed (landed 2026-12-28).** The room "What changed" is read from the git history of the game's own folder, for any
engine and with no report ([floor-plan.md](floor-plan.md), "What changed is read from the game's own folder"). Measured with
`scripts/floor/walk.mjs`: `castra-clausa`, on which no agent has reported, went from 0 of 0 rooms with a fact to 1 of 1, `rtai` from
3 of 5 to 4 of 6. Not in it: engine and version, build size, a drafted `pof.game.json`, and work not committed yet.

B1 came first: it makes Blender and Unreal work visible, and it was small. B2 is the centre of managing. B3 and B4 make the facts worth trusting.

**Who works a thought.** Today Poof starts a hidden Claude in a separate worktree, with Poof's tools only (`--strict-mcp-config`), so it cannot
reach Unreal. Adding the tool is not enough: Unreal's tool server belongs to the open editor, which has the main checkout open and not that
worktree. The owner's own session in the game folder does not have this problem, and it already receives the inbox through `poof-inbox-hook`.

## C. Aiming the sweeps

Of the 1,130 commits of the night of 2026-12-23, 393 (35 %) changed only app code that this plan retires; 205 touched the Floor Plan.

1. **Rebuild `context-map.json`.** 68 of its 180 contexts hold no files and 72 hold only code that retires. The target is about 25 contexts: Floor
   Plan layers, Hall, facts and drift, agent surface, voice, story.
2. **Change `scope` in `.ai/manifest.yaml`.** It still says "building UE5 C++ games: headless engine tooling", and the sweep decides by it what is in scope.
3. **Freeze what retires**: until its wave, no findings there (`neverSweep` in `.claude/scan-sweep/config.md`).
4. **Three lanes**: `--develop` builds B1-B6; `--stabilize` covers the Floor Plan and the agent surface; one round in five opens a real game at 1440 and 390 px
   instead of reading files.
5. **Measure a sweep by the owner's work**: rooms with facts Poof read itself, facts with proof, decisions waiting, clicks from question to answer.

## The 64 open items of the last sweep

| | Items | |
|---|---|---|
| **No verdict needed**, they go with waves 1-4 | 45 | N23-02 to 05, 07 to 15, 17, 19 to 22, 26, 27, 31, 33 to 43, 45 to 55, 60, 61 |
| **Part of B** | 2 | N23-64 is B2, N23-16 is B5 |
| **Your verdict still counts** | 10 | N23-01 (its `/story` half), 06, 18, 23, 24, 25, 30, 32, 44, 58 |
| **Browser engine**, separate from this scope | 7 | N23-28, 29, 56, 57, 59, 62, 63 |

N23-06 (a copy of the database before an upgrade) becomes a condition of wave 5.

## First step

One trial that serves both halves: an agent makes one prop in Blender and places it in an Unreal level, without Poof. It shows what an agent
leaves behind (files, captures, logs) and gives B1 and B3 a real sample. Blender 4.2, Unreal 5.8 and 5.9 are installed here. Epic's tool server is
in `.mcp.json` and was not running on 2026-12-23. No Blender tool server is configured.

## Decisions (owner, 2026-12-23)

1. **`/status` goes away.** The areas of the Floor Plan are designed to hold the metadata of a game. This lifts the freeze of 2026-12-19,
   and with it Production, the pipelines and the built-in samples retire (wave 1). The alternative was to keep about 119,000 lines and
   redesign `/status`.
2. **The owner's own Claude Code session works a thought by default.** Poof's hidden run stays as an option for games without an open editor.
3. **The browser engine (`standard/`) and the marketplace are separate subprojects.** This plan and the Floor Plan sweeps leave them alone.
4. **The `/zelda` learning loop goes**, with its reference rows' code. The table `reference_wrappers` stays until wave 5.
5. **Poof manages games of any engine, and a real game keeps its metadata in Poof.** A game names its own collections of records; no list of
   engines, genres or kinds stands in the way. **Two kinds of files are kept apart**: an asset the game uses is always in the game's own codebase; a file
   that only helps to manage or make the game belongs to Poof. The folder that holds a file decides, not a label.
6. **The old tool output at the root goes.**
