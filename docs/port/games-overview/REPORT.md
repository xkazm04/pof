# Blueprint in the game Cockpit

The owner's choice was clarity. Each project opens on a single illustrated overview. The denominators, recorded checks and earned readiness levels stay separate. Cast keeps the preview beside the collection and the document beside the character.

## Open in PoF

Use the running app's origin with these paths. The links use the normal local port. Validation used a separate development server on 3417, stopped after measurement.

| Destination | Address |
| --- | --- |
| Pillars Overview | [Cockpit](http://localhost:3000/layout?legacy=0&v=cockpit&g=pof&c=items) |
| GTAI Overview | [Cockpit](http://localhost:3000/layout?legacy=0&v=cockpit&g=gtai&c=quests) |
| Pillars Cast | [Cast](http://localhost:3000/layout?legacy=0&v=cockpit&room=cast&g=pof&c=items) |
| GTAI Cast | [Act index](http://localhost:3000/layout?legacy=0&v=cockpit&room=cast&g=gtai&c=quests) |
| GTAI group | [Act 1](http://localhost:3000/layout?legacy=0&v=cockpit&room=cast&g=gtai&c=quests&group=act1) |
| Rivet | [Visual set](http://localhost:3000/layout?legacy=0&v=cockpit&room=cast&g=gtai&c=quests&character=rivet&sheet=visual) |

GameSelector still changes games. Overview is first. Cast follows the existing rooms for each game through the game definitions and `roomsOf`. The same lab codec handles `room`, `group`, `character` and `sheet` with `lore`, `visual`, `voice` or `connections`. Voice keeps its own `room=voice&cast=…`. Cockpit, Studio and Production retain their order. The winner's second cover moves into **Compare** to make room for the active game's operations. Evidence and Compare use dialogs. Character and group navigation participates in browser history. The search shortcuts belong to Search studio while Blueprint is mounted. The shell's Search button remains available.

### Before and after

| Surface | Earlier | Now |
| --- | --- | --- |
| Cockpit | [GTAI before cutover](media/old-cockpit.png) | [Pillars Overview](media/live-overview.png) · [narrow](media/live-overview-narrow.png) |
| Cast | [Winning fold-out](media/cast/winner-1-load.png) | [GTAI in the shell](media/live-cast.png) · [narrow](media/live-cast-narrow.png) |
| Character | [Winning Rivet sheet](media/cast/winner-2-row-click.png) | [Visual set](media/live-visual.png) · [narrow document](media/live-sheet-narrow.png) |

## 1. Fidelity and behavior

[Inventory](INVENTORY.md), [design decisions](DESIGN.md) and [role selectors](roles.json) preceded implementation. The winner is measured as four mutually exclusive states at 1440 × 900. Each number below is a deviation count. All 27 reference entries and 27 port elements were present. There were **0 deviations, 0 accepted differences, 0 tolerance changes and 0 selector corrections**.

| Contract | Roles and final counts | Total |
| --- | --- | --- |
| [Overview](overview.contract.json) | cover-title 0, project 0, section 0, coverage 0, figure 0, label 0, meter 0, segmented 0, mark 0, checks 0, readiness 0, cast-link 0 | 0 / 12 |
| [Cast](cast.contract.json) | toolbar 0, cast-title 0, stamp 0, thumbnail 0, legend 0, preview 0, name 0 | 0 / 7 |
| [Group](group.contract.json) | card 0, card-image 0, card-name 0 | 0 / 3 |
| [Sheet](sheet.contract.json) | tabs 0, sheet-tab 0, document 0, reading 0, prose 0 | 0 / 5 |

The first run found five differences. The default preview painted the first stamp as a selection before hover or focus, changing its ink and left border and the same two properties on its thumbnail. The preview now has a separate initial state. The first sheet tab also took focus on arrival and drew an inset shadow. The tab strip now retains focus during keyboard navigation and leaves initial document focus alone. A later live check caught the bottom Cast row under the Cockpit status strip. A height query tightens the gaps inside short desktop containers. The browser now checks the entire last portrait and footer.

The original instruments ran in Chromium against the unchanged winner and an ignored Next page mounting the real components, styles, tokens and API reads. The helper partitions roles by state, verifies every captured selector and runs one browser at a time. For the Cast frames it enters the winner through a local redirect to its existing `#people/gtai` address. Only the Next development indicator is hidden for screenshots.

| 1440 × 900 pair | Winner load | Port load | Winner click | Port click |
| --- | --- | --- | --- | --- |
| Overview → Compare | [load](media/overview/winner-1-load.png) | [load](media/overview/port-1-load.png) | [Compare](media/overview/winner-2-row-click.png) | [Compare](media/overview/port-2-row-click.png) |
| Cast → Rivet | [load](media/cast/winner-1-load.png) | [load](media/cast/port-1-load.png) | [Rivet](media/cast/winner-2-row-click.png) | [Rivet](media/cast/port-2-row-click.png) |

Both runs of `side-by-side.py` produced all four frames with zero page errors. The contract is about computed styles on the named roles. Content, available art, the active-game layout and the host chrome differ.

### Reproduce

Use an independent, writable SQLite backup at `C:/t/pof-blueprint-check/scratch.db` without a Rivet draft. Set `POF_DB_PATH` to that absolute path in both terminals before starting. The write driver rejects other paths, symlinks, hardlinks and a server that does not confirm the same database. The repo test runner also isolates each worker. No test writes were directed to the shared database.

```powershell
$env:POF_DB_PATH = 'C:/t/pof-blueprint-check/scratch.db'
node scripts/games-overview/harness.mjs
node node_modules/next/dist/bin/next dev -p 3417
```

In the other terminal, run the following in order. The original capture used `style-contract.py capture` once before the cutover. The equivalent `node scripts/games-overview/fidelity.mjs capture` regenerates the reference contracts from the winner only.

```powershell
$env:POF_DB_PATH = 'C:/t/pof-blueprint-check/scratch.db'
node scripts/games-overview/fidelity.mjs check
node scripts/games-overview/fidelity.mjs frames
node e2e/blueprint-overview.mjs
node e2e/blueprint-cast.mjs
Remove-Item -LiteralPath 'src/app/blueprint-harness/page.tsx'
```

Stop the measurement server after the page is removed. Run repository gates with that page absent.

### Browser assertions

* The shell driver compared the three output fractions for each game and each acceptance and readiness count to the live API. It opened covers, metrics, nonempty counts, manifest rows, the unknown-game footer, Compare and its L2 cells. It exercised 9 + 9 + 3 dimensions, 47 + 16 + 15 filter chips and 3,743 + 665 + 56 record positions across those views. These 4,464 positions include the same steps and entities under different dimensions. It checked the counts and keyboard-selected details, scoped group, text search, zero-result recovery, nested evidence and return to the selected record, and all six method definitions.
* Ctrl K, ⌘ K and / each focused search. Arrows, Enter, Escape, ? and the guide button worked. Searching from Pillars for Juno Stitch opened Nurse's GTAI sheet. The test switched games, opened the Pillars seed record and character pipeline, and followed a direct visual-sheet link. Both themes repainted on both surfaces, from RGB (221, 227, 236) to (10, 14, 20) and back. At 1440 × 900 the Overview project and operations were 673 and 675 px wide. The GTAI preview and fold were 348 and 1,000 px wide. The sheet reader was 974 px. The new surfaces had 0 px horizontal overflow at desktop and 390 × 844.
* The Cast driver checked act and role grouping, 9 role pages, 9 non-default filters, clearing, alias search, pointer and focus previews, Tab, directional movement, Home, End, Enter, group switching, browser Back, adjacent sheets, facets, act links and the four document sections. It checked source documents, the casting log, rounds, candidates, quest lines, links to exact production records and back, the art library and its document tab. The image driver decoded the selected art, inspected the actual transform for 1× to 6× zoom, fit and four-way pan, and exercised button, wheel, drag, double-click, Page Up and Page Down controls.
* The save run verified **11** consecutive POST responses, fresh GETs and SQLite revisions for Rivet. It covered biography, notes, a source excerpt, set order and notes, per-image review, key art, decision, request, restore, undo and final restore. Reload retained the changes. The final draft is null. The revision advanced by 11 to reject old writes. Voice tables, look and art decisions, all unrelated proposals, King and Rivet's original sources were unchanged.

## 2. Quality gates

`npm run check:games-overview` is part of `npm run validate`. The real run walked 45 feature files in Blueprint, operations, the common and server modules, and the API. The additional strict check diagnoses those feature sources. Repo typecheck covers the integration paths. The reachability walk has its own whole-product denominator.

`npm run prove:games-overview` drives the same checker against temporary trees. Empty discovery returned 2, the 10-file clean fixture returned 0, the 11-file broken fixture returned 1 and the proof runner returned 0. No production source was changed to run the negative cases.

| Check | Checked | Violations | Seeded violations detected |
| --- | ---: | ---: | --- |
| Boundaries | 37 | 0 | 1 shared import of server code |
| Cycles | 37 | 0 | 1 two-module cycle |
| Hygiene | 37 | 0 | 6 across any, double cast, raw JSON parse, raw key listener, swallowed catch and rejection |
| File size | 45 | 0 | 1 at 401 lines against 400 |
| Token use | 30 | 0 | 2 for literal color and px |
| Generated output drift | 2 | 0 | 1 failed generation check naming both stale outputs |
| Type floor | 31 | 0 | 1 at 13 px |
| Narration | 23 | 0 | 1 prototype aside |
| Keymap | 1 registry, 31 bindings | 0 | 1 duplicate Enter in Cast |
| Strict TypeScript | 37 | 0 | 5 diagnostics, TS1484, TS2322, TS2375, TS1294 and TS7006 |
| First-load JS | 2 routes | 0 | 2 oversized closures, 400,086 and 400,136 bytes |
| Reachability | 6,849 code files | 0 | 2 for a retired file and re-export |

The strict settings include unchecked indexing, exact optional properties, verbatim module syntax and erasable syntax only. A single generator, `node scripts/generate-blueprint.mjs`, produces CSS and its typed property references. The rejected token candidates and reasons are in the inventory. Inter and IBM Plex Mono ship with their licenses. The feature adds co-located styles for the calibrated type, grid, patterned bands, image crops, document rail and cover lettering. It uses the lab's panels, buttons, fields, status tags, legend, themes and hotkey service. The same arrows move different things depending on focus. Image pan, record selection, section tabs and the portrait collection have separate keymap modes.

### Repository checks

| Command | Result |
| --- | --- |
| `npm run typecheck` | exit 0, no diagnostics |
| `npm run lint` | exit 0, 0 errors, 1,072 warnings outside changed files, 0 warnings on changed paths |
| `npm run check:tokens` | exit 0, all 3 roles passed |
| `npm run check:games-overview` and `npm run prove:games-overview` | both exit 0, all 12 checks green on the port and red on their seeds |
| `npm run test -- --maxWorkers=6` | exit 1 during development, 3,031 files passed, 5 failed, 11 skipped. 21,060 tests passed, 5 failed, 67 skipped, 3 unhandled errors. |
| Focused rerun on the committed implementation | exit 0, 123/123 tests in 17 files, including both lab type-floor scans |
| Fresh comparison of every failing or error-producing suite with a67350f00 | 1 matching assertion failure and 3 matching unhandled errors on each revision. No remaining branch-only failure in the rerun. |

The full run began before the temporary measurement page was removed and before the current-step index was corrected. Its route test detected `/blueprint-harness`. Its Blueprint test saw an unassigned artifact on a valid step marked “Outside current ladder”. The page was removed after measurement, and the step index now comes from the registry independently of game assignment. The Art room and New Session tests also failed to find asynchronously rendered controls in the full run. Both passed on fresh runs without edits to those suites. The second run covered the affected suites.

The original tree was exported with `git archive --format=zip --output=base.zip a67350f00` into an isolated directory outside the checkout, using the same installed dependencies and `node scripts/gen-pipeline-registry.mjs`. Its 8-suite comparison passed 61/62 tests. The branch ran those suites plus the three new production tests and passed 64/65. Both had the following identical problems.

* `src/__tests__/components/story/gtaiCampaignMap.test.tsx:55` expected a protected beat to have state `locked` and received `open`.
* Shiki’s Oniguruma WASM loader reported `(intermediate value).stream is not a function` once from `blueprint-transpiler-game-systems.test.tsx` and twice from `useBlueprintTranspiler.test.tsx`. These are existing transpiler suites. Mesh-split passed in this environment.

Run the first command on the isolated base and again on this branch with `blueprint-production.test.ts` appended. The second command is the focused branch run.

```powershell
npm run test -- --maxWorkers=2 gtaiCampaignMap.test.tsx blueprint-transpiler-game-systems.test.tsx useBlueprintTranspiler.test.tsx NewSessionPriorities.test.tsx cockpit/artRoom.test.tsx shell-surface-map.test.tsx mesh-split
npm run test -- --maxWorkers=1 blueprintCast.test.tsx blueprint-production.test.ts blueprint-cast.test.ts shellTypeFloor.scan.test.ts oneShotTypeFloor.scan.test.ts activeGame.test.tsx layout-lab/operations cockpit.test.tsx labRoute.test.ts useLabRouteSync voiceRoomParam shell-surface-map.test.tsx cockpit/artRoom.test.tsx NewSessionPriorities.test.tsx mesh-split
```

## 3. Scale and work

`npm run check:games-overview` runs one split, production-mode minified browser build with Rolldown. It follows the static closure of Blueprint and includes the lazy Cast chunks once on a direct Cast visit. The limits are **393,216 raw bytes and 122,880 gzip bytes per route**. These numbers measure the additional client JS in a running Lab. They exclude React, Next, CSS, media, fonts and API responses. They are not a Next development transfer trace.

| Entry | Raw bytes | Gzip bytes | Budget result |
| --- | ---: | ---: | --- |
| Overview | 157,047 | 45,723 | pass |
| Open Cast after Overview | 123,972 | 42,097 | incremental |
| Direct Cast, including Overview dependencies | 281,019 | 87,820 | pass |

Before deducting already loaded host imports the same build reports 695,345 / 154,814 bytes for Overview and 818,322 / 196,480 for Cast. The checker verifies the static import paths from LayoutLab to the active-game store, lab route codec and step-verdict hook before deducting them. If a link moves outside those host paths it is charged to the feature again.

`node e2e/blueprint-overview.mjs --scale-only` intercepts the Cast GET in the test browser. It expands the 46 GTAI sheets and group memberships tenfold. The production route contains no fixture flag. The final full driver measured **460 sheets**, 245 mounted act stamps across the separate group windows, **18 maximum mounted results** against the 40-card limit, and **449 maximum descendant elements** against 1,200. Thirty searches cycled through 46, 1 and 460 matches. The input-to-two-frames p95 was **51.6 ms** against a reporting target of 150 ms. End and Home reached the actual last and first IDs. A 1.25 s idle observation saw **0 DOM mutations**. Work counts are assertions. Time is reported only.

The shared window component limits long manifest, evidence, search, Cast, gallery, picker and proposal collections. The index is reused while the query changes. Resizing changes the number of columns. Documents scroll as documents. Sharp reads dimensions on the server and caches by file timestamp. The product requests thumbnails and selected images. Changes to the artifact cache and judge notifications invalidate production reads. Window focus and explicit refresh re-read both sources. A successful draft save returns the validated revision. The inherited operations panel keeps its existing 45-second lane refresh.

## 4. Cutover and reachability

Before editing, `npm run test -- --maxWorkers=3 mesh-split activeGame.test.tsx gameHomeLanes gameHomeBuildHealth cockpit.test.tsx` on a67350f00 passed **62 tests in 7 files**. The cutover commit ae05b9b8c removes three modules, moves six reusable ones to operations and rewires Studio to use the same components. The checker walked **6,944** files, inspected **6,849** JS/TS paths and parsed candidate symbol and import hits. It skipped 95 non-code files. **0 retired paths and 0 references** remain. The hyphenated `game-home-*` DOM hooks continue to support the behavior tests.

| Former GameHome fact | Current location |
| --- | --- |
| Game title and engine | Existing Cockpit header and illustrated cover. Engine binding, adapter, root or deferral in the facts panel. |
| Canon and pitch intake | Rules across profiles, cached state and pending proposals below the manifest, with unavailable and retry states. |
| Coverage | Three produced / inventory fractions, the declared-target line and per-pipeline coverage text. |
| Pipeline readiness and plans | Manifest and its evidence detail show fit, coverage, note, best earned rung, unmeasured, unregistered or planned state. |
| Lanes | Shared control room with runner and lane details, reports, frames and lane selection. |
| Build health | Shared build evidence, lane filter, clear and retry beneath the lane panel. |

No fact category was dropped. The old container, client aggregation and parallel pipeline table are gone. The new reader uses the product's seeded entities, registry, artifact, lifecycle, readiness, feature, craft and judge readers. Game ownership requires the same catalog and entity. A missing owner does not decide whether a step is current.

### Read and write evidence

The scratch copy produced **806 checks**. Pillars had 790 (454 passed, 247 pending, 87 deferred, 2 failed), GTAI had 5 (4 passed, 1 deferred) and 11 were unassigned. The latter remain inspectable outside both totals, with 3 judge and 42 craft records. Pillars had output on 33/35 pipelines, 348/359 current steps and 158/599 entities. GTAI had 1/30 pipelines, 5/310 steps and 1/1 entities, with 8 further plans. Neither declares a target. Readiness in reached, blocked, waiting, unmeasured order was **128, 179, 41, 11** and **4, 0, 1, 305**. The prototype lacked current audit and binding inputs. Live readings use `buildSwimlane` and `readinessOf`, with rungs only on reached cells. The 461 Pillars craft grades include 280 stale and 14 superseded records. History is kept separate from current standing. The 165 UE feature readings belong to Pillars.

`GET /api/games/blueprint` supplies evidence. `GET /api/games/blueprint/cast` supplies 49 sheets from character seeds, GTAI's cast and quest records, story references, art and voice casting. GTAI has 30 registered characters, 6 additional roles and 10 set pieces. The 69 positions across eight act pages include 11 outside the proposed acts. Pillars has two named characters and one pipeline exemplar. The source returned 103 voice candidates, 21 rounds and 23 lines. Media uses existing project media URLs plus allow-listed Cast thumbnails and originals.

No existing write accepts sheet-level text or visual proposals. One operator-guarded **POST /api/games/blueprint/draft** validates the schema, game, character, editable sources and library membership. It uses the existing PoF connection and a per-game, per-character revision in `cast_sheet_drafts`. A stale write returns 409. Restore stores a null proposal at the next revision. Undo is another checked write. Proposals do not rewrite canon, source images, casting or approval tables. There is no browser-storage fallback.

## Follow-ups

* The worktree resolves 46 of the winner's 53 project images. Three generated Vael studies and four prologue concepts were absent. Supply the original files in the configured project roots to see them. The port shows empty states and dashed illustrative portraits where needed. It never substitutes the staged export.
* The existing top-level shell may clip its own controls at phone width. The measured Blueprint surfaces stack and scroll within their container. The GTAI runner and build panels report the missing game root on this machine. A bound runner is needed to inspect actual frames and build evidence.
* Changes made outside this tab to Cast sources become visible on focus, re-entry or Refresh records. Concurrent edits use conflict detection. Act placements and look requests remain proposals pending review.
* The shared host exceeded 75% aggregate CPU during concurrent activity. I reduced the test workers' processor affinity and delayed new measurements until load fell. I could not guarantee the machine-wide CPU ceiling. RAM samples remained below 75%. The development server ran only on port 3417, with one browser at a time, and was stopped. The local measurement page was removed.
