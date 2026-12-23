# PoF documentation

**PoF (Pillars of Fortune)** is a Next.js 16 / React 19 web app that drives UE5 ARPG game development: it holds authoring truth in SQLite, dispatches Claude Code CLI sessions to produce real engine artifacts, and verifies them against a live Unreal Engine 5.8 project via a companion bridge plugin.

> New here? Read [`architecture/overview.md`](architecture/overview.md) first — it's the system map and links everything below.

## Architecture

The whole-app architecture, one doc per subsystem:

| Doc | Covers |
|-----|--------|
| [architecture/overview.md](architecture/overview.md) | System map, the app↔SQLite↔UE contract, subsystem index, a catalog row's lifecycle |
| [architecture/ui-shell.md](architecture/ui-shell.md) | The page at `/` and its lab shell: views, Category→Catalog→Entity tree, the Baseline composition screen, the server-backed produce→persist→rollup loop, §8 One-Shot Authoring |
| [architecture/module-system.md](architecture/module-system.md) | The module data that stayed after the module screens were deleted: the sub-module registry (checklists, knowledge tips), the feature dependency graph, the per-module evaluator passes |
| [architecture/prompts-and-cli.md](architecture/prompts-and-cli.md) | The prompt builder, the `CLITask`/`TaskFactory` abstraction, the `@@CALLBACK` result-capture flow, where Claude runs start, skills packs |
| [architecture/state-and-persistence.md](architecture/state-and-persistence.md) | Zustand v5 stores (+ persist gotchas), the SQLite `*-db.ts` layer, the `{success,data}` API envelope |
| [architecture/runtime-patterns.md](architecture/runtime-patterns.md) | The typed event bus, the `Lifecycle` protocol, server jobs and schedules, and the enforced coding conventions |
| [architecture/storage-retention.md](architecture/storage-retention.md) | Scratch-folder retention across the workspace: the `.poof-scratch.json` marker every created folder carries (owner, purpose, ttl after the newest file, `.keep` pins), `scripts/storage/sweep.mjs` (scratch / repo / unclaimed / loose, dry run, budget warning) and the `capRuns` ring buffer for capture tools |
| [architecture/procgen-contract.md](architecture/procgen-contract.md) | The `ProcgenSpec` model: the per-engine ignored-field matrix, the seed/RNG determinism contract, the connectivity repair pass, and the rung each cross-engine parity claim is made at |
| [architecture/storygraph-standard.md](architecture/storygraph-standard.md) | The `pof.storygraph/1` interchange standard: the closed 7-kind node vocabulary + per-project profile, the state-variable declaration contract, the typed `Cond` grammar, the two validation altitudes (structural findings vs state *leads*), the text/localization budget, and the revision-change classes |
| [architecture/game-workspaces.md](architecture/game-workspaces.md) | Multi-game workspaces: the code game registry (`pof`, `gtai`), the derived-game rule (game = the entity's canon profile, no stored column), per-game pipeline manifests (reuse / reskin / planned), the absent-value convention, the per-game engine binding (unbound → `deferred`), the `pof.godot-evidence/1` Godot evidence adapter (L2 + `godot-*` harness gates), and the authored-provenance door on `POST /api/catalog-entities` |
| [architecture/studio.md](architecture/studio.md) | The game Studio: threads (a resumed Claude session per `studio/<slug>` worktree), the board of live PoF views the session composes through ONE validation door (closed view vocabulary, figure-free titles, bindings, card + op caps), record-before-effect ops with host-owned undo and Stop, asks on the decisions board that continue the thread, and the `studio` page in the Night room |
| [architecture/project-status.md](architecture/project-status.md) | A game's project status (the Floor Plan data plane): the `pof.dimensions/1` decision set (eight areas, the id renames and their in-place migration) and `pof.status-snapshot/4`, the `gs_*` tables with append-only history, the validated one-transaction writes, the agent's room and hall views (`setView`, typed blocks) and the launch countdown, the owner click -> inbox -> agent loop (`x-poof-gate`, supersede, ack once, expiry as a write), readiness / ranking / dominant rules, the `/api/games/[gameId]/status/*` routes, the image and media routes (`files/image`, `files/media`), the `/floor/**` read routes, the Floor Plan ops (`setStructure`, `setLore`, `setSurvey`) and production's economy and achievements parts, media facts at import, and the page: Floor Plan v2 (`src/components/floor/`) as every game's cockpit Overview, with the Hall |
| [architecture/dispatch.md](architecture/dispatch.md) | Thoughts: the owner's directions sent from the Floor Plan hall, each worked by a headless Claude run in its own game worktree (`thought/<id>`) following a `pof.recipe/1` recipe (parts gated `review`/`auto`, `pick` items through Decision Studio, the fitted recipe saved in `<game>/poof/recipes/`), the review form, apply (the game's gates, then merge) and the `stuck`/`interrupted` states |
| [architecture/floor-plan.md](architecture/floor-plan.md) | **How the Floor Plan works today**: layers L0 (plan), L1 (rooms), L2 (records), lore and the Hall; the data path and both caches, the address grammar, how to add a record kind, keys, Find, gates |
| [architecture/floorplan-v2-port.md](architecture/floorplan-v2-port.md) | The port plan for Floor Plan v2: the owner-approved static prototype (L0 map, L1 tables, L2 item pages, Codex/lore, The Hall) that replaced the old Floor Plan and `/decide` (status: ported, cut over 2026-12-21); data gaps, agent-managed structure, themes as data, decisions, gates, work packages, cutover and deletion, what is left |
| [architecture/floor-first-scope.md](architecture/floor-first-scope.md) | **Proposed 2026-12-23**: Poof as the layer that reads a game and the place to manage it. Clean-up waves with sizes, Floor Plan features B1-B6, how sweeps are aimed, three open owner decisions |
| [architecture/pipelines-descope-plan.md](architecture/pipelines-descope-plan.md) | The decommission plan for the legacy module shell (Layer 1) and the catalog-pipeline lab (Layer 2): owner decisions, what is kept (/status, /story, pof-mcp routes), Tracks A (now: boundary tool, keeper moves, know-how harvest, legacy deletion), B (Floor Plan at / - done for every game 2026-12-21 with the Blueprint cockpit retired - 3D, sims page, provenance) and C (after the owner's go; C3/C4 blocked on the /status redesign), with the corrections to the earlier pipelines-only plan |
| [knowledge/ue5/README.md](knowledge/ue5/README.md) | UE5 reference harvested from the legacy module shell before its deletion: live sources by pointer (gotchas, checklists, review check sets) and per-area notes with source citations |
| [knowledge/genre-templates/README.md](knowledge/genre-templates/README.md) | The 16 genre genome templates and archetypes from the legacy genome library, mapped to the genre and mechanics guides |
| [knowledge/mechanics/README.md](knowledge/mechanics/README.md) | Game-mechanics knowledge from 200 acclaimed games in 10 genre buckets: universal primitives, a fun checklist, per-genre guides with start recipes, and one sourced card per game |
| [knowledge/realtime-visuals.md](knowledge/realtime-visuals.md) | Browser graphics field guide from the ten overnight showcase games: technique cards with measured numbers, failed approaches, reusable modules |
| [knowledge/genres/README.md](knowledge/genres/README.md) | Per-genre playbooks mined from fresh GitHub game repos (10 genres), and how `buildProjectContextHeader({ genre })` injects their rules |
| [agents/bring-a-game-into-poof.md](agents/bring-a-game-into-poof.md) | The entry point for an arriving agent (Claude Code, Codex): start Poof on :3001, connect pof-mcp, follow `poof_status_guide`, offer the inbox hook, show the user the Floor Plan |
| [agents/run-hygiene.md](agents/run-hygiene.md) | Run hygiene for agent runs on a game: one home per run (`~/.pof/games/<id>/runs/<run>/{scratch,deliverables}`), no scratch in the game repo, lean captures (JPEG strips, H.264 reels), and closing a run with `scripts/runs/game-runs.mjs close` (plus `footprint`) |
| [architecture/decision-studio.md](architecture/decision-studio.md) | The Decision Studio (answered in the Floor Plan's Hall since `/decide` was deleted 2026-12-21) and the council: explorations, rounds and variants in Poof's DB with media in `~/.pof/games/<id>/explore/`, the gated submit (pick -> `recordOwnerAction`, override, more), self-contained sandboxed spikes, the council runner (claude/codex seats, attempts / judge / synthesis, blind until reveal, machine-wide cap), its routes and the pof-mcp `decide` and `council` groups |
| [architecture/standard.md](architecture/standard.md) | The Standard (`standard/`): the headless core for web-playable games, its import boundaries and gates, the `@pof-std/contracts` wire formats (`pof.package/1`, the AI block and `pof.ai/1`, `pof.evidence/1`, `pof.game/1`, `pof.framework/1`, `pof.knowhow-proposal/1`, challenge / transcript / certificate), and how the app imports it |
| [architecture/marketplace.md](architecture/marketplace.md) | The public Poof marketplace front (`apps/marketplace/`): a separate static-export Next.js app, its routes (cover, make spreads, sample previews, "What Poof does" as the Crate on desktop and Ink to Life on phones), the data + `FACTS` files, tokens and fonts, the art import and measured sizes, its boundary and gates |
| [architecture/test-infrastructure.md](architecture/test-infrastructure.md) | Decision record for the vitest infrastructure: one SQLite file per worker (never `~/.pof/pof.db`), the 60 s global test/hook budget (no per-test timeout below it, guarded by a test), and LF-pinned `*.snap` |

## Catalog pipeline

The system that turns a catalog "row" (item, monster, quest, material, …) into a tested, UE-wired pipeline — the focus of recent work:

| Doc | Covers |
|-----|--------|
| [catalog/index.md](catalog/index.md) | The StepSpec chassis: catalogs, rows, archetypes, `ArchetypeStep`, config-complete |
| [catalog/AUTHORING.md](catalog/AUTHORING.md) | How to author a row — the recipe + the per-CLI loop; §Alternative: One-Shot Mode |
| [catalog/WIRING-AND-ACCEPTANCE.md](catalog/WIRING-AND-ACCEPTANCE.md) | The UE↔SQLite data contract + the acceptance ladder, L0 to L4, + the parallel-dev model |
| [catalog/PIPELINE_REVIEW.md](catalog/PIPELINE_REVIEW.md) | The step-archetype library + per-row archetype sequences |
| [catalog/ARPG-LAWS.md](catalog/ARPG-LAWS.md) | The Diablo/PoE-grade systems reference content must obey |
| [catalog/QUALITY-GATE.md](catalog/QUALITY-GATE.md) | The blocking content-fidelity + wiring review |
| [catalog/L3-L4-RUNNER.md](catalog/L3-L4-RUNNER.md) | The L3/L4 test-gate runner that drains deferred gates into real verdicts |
| [catalog/E2E-COVERAGE.md](catalog/E2E-COVERAGE.md) | The Playwright walker + vitest guard that e2e-cover every registered pipeline (CLAUDE.md Rule 5) |
| [catalog/LEGACY-SALVAGE.md](catalog/LEGACY-SALVAGE.md) | UE gotchas / known asset paths migrated into the Project Canon |
| [catalog/HARNESS-APPLICABILITY.md](catalog/HARNESS-APPLICABILITY.md) | How the Observation/Scenario harness wires across pipelines as the L3 (runtime) / L4 (visual) verification engine — observed behaviour over symbolic green |

## Feature & capability map

| Doc | Covers |
|-----|--------|
| [features/README.md](features/README.md) | Going-forward (Blueprint) capability map: the 35 registered catalog pipelines, one folder each, + the LLM↔Unreal harness, with the shared [pipeline architecture](features/pipeline-architecture.md) reference |

## UE integration & generation

| Doc | Covers |
|-----|--------|
| [ue5-companion-plugin-design.md](ue5-companion-plugin-design.md) | The PoF Bridge editor plugin (HTTP on :30040 — status, manifest, test runner, snapshots) |
| [ue5-capability-integration-candidates.md](ue5-capability-integration-candidates.md) | Backlog of native UE 5.6/5.7/5.8 features to target (engine-side) |
| [ue58-mcp-convergence-plan.md](ue58-mcp-convergence-plan.md) | Prototype plan for converging PoF's UE control surface onto UE 5.8's first-party MCP (Candidate G) while keeping the verification moat |
| [ue58-mcp-phase2-tool-map.md](ue58-mcp-phase2-tool-map.md) | Per-tool DROP/PORT verdict: our 40 MCPUnreal tools vs Epic's 5.8 first-party toolsets (the Phase 2 scope) |
| [concepts/UE/](concepts/UE/README.md) | **Maintained UE reference + followups** for future sessions — L4 autonomous visual capture (architecture + headless-launch recipe) and the UE followups backlog |
| [asset-needs.md](asset-needs.md) | The `asset-needs/1` contract and `npx tsx scripts/asset-needs.ts bp`: a game's inventory, its own scores and its asset needs (missing, scored low), read from its files into the tracked `asset-needs/<project>.json` for gravitone |
| [visual-generation-roadmap.md](visual-generation-roadmap.md) | The asset/character generation directions (what PoF *generates*: 2D/3D/material/rig) |
| [animation-capture-pipeline.md](animation-capture-pipeline.md) | **The autonomous animation pipeline**: text → Veo video → MetaHuman markerless capture → IK-retarget to Manny → harness render → VLM grade. The 5 hard-won fixes, the numeric+VLM verification, and the plan to remove Gemini (Leonardo/Wan video gen + Qwen-VL critique) |
| [parallel-development-plan.md](parallel-development-plan.md) | **4 concurrent Claude Code streams** building a Jedi vertical slice (environment / character / actions / inventory): the worktree+content isolation model, the shared-code coordination zones, per-stream scope + frame/observation acceptance, the integration order, and paste-ready kickoff prompts |

## Conventions

Project conventions (import alias, logger, chart-colors, timing constants, the catalog-authoring rules) live in [`.claude/CLAUDE.md`](../.claude/CLAUDE.md); the enforced subset is summarized in [architecture/runtime-patterns.md](architecture/runtime-patterns.md).

## Process artifacts (not maintained)

The doc map above is the curated, maintained set. Two subtrees hold **dated, point-in-time process output** and are intentionally *not* part of it — do not treat them as current architecture:

- **`harness/`** — scan reports and fix-wave logs from autonomous/agentic runs (e.g. `harness/zen-perf-scan-2026-06-14/`, `harness/ui-perfectionist-2026-04-28/`). These are kept because a handful of source files cite a specific report as the provenance for a tuning decision (e.g. `src/lib/combat/damage.ts` → `harness/zen-perf-scan-2026-06-14/02-combat-damage-tuning.md`), so they are load-bearing references, not deletable cruft — but they are frozen snapshots, not living docs.
- **`contexts/`** — generated context-scan reports (gitignored; see `.gitignore`).

When you need current truth, use the `architecture/` and `catalog/` docs above, not these.

## Recent additions

- **2026-07-23** — **Dual-execution program handbook**: [dual-execution-program.md](dual-execution-program.md) — 16 of ~31 pipelines reviewed with a browser duel (`kiro/saber-arpg`) + UE FeatureLab realizing the same `pipeline_artifacts` SOR; per-domain review recipe, runtime-evidence standards, and the remaining domains grouped for PARALLEL sessions (World/Characters/Narrative/Systems). Spec: [research/dual-execution-preview-spec.md](research/dual-execution-preview-spec.md); live registry `src/lib/preview/realization-facts.json` → /status B/U markers.
- **2026-06-23** — Autonomous animation pipeline proven end-to-end: text → Veo video → MetaHuman markerless body capture → IK-retarget → Manny → render → VLM grade (42/100, first clip). Full backbone + the Gemini-removal plan (Leonardo/Wan for video gen, Qwen-VL for the critique) in [animation-capture-pipeline.md](animation-capture-pipeline.md).
- **2026-06-19** — Autonomous UE: `src/lib/ue-launch` (headless 5.8 launcher) + L4 visual capture wired into the test-gate runner (launch → render → Gemini, no operator). Reference + followups in [concepts/UE/](concepts/UE/README.md).
- **2026-06-18** — UE 5.8 first-party MCP research: Epic shipped an official MCP server (`AICallable` / Python Toolset Registry, tool-search, in-editor Terminal). Refreshed [Candidate G](ue5-capability-integration-candidates.md) and added a [convergence prototype plan](ue58-mcp-convergence-plan.md) — adopt the control surface, keep PoF's verification moat.
- **2026-05-27** — Scheduled nightly builds: a server-side cron (`src/instrumentation.ts`) runs a chosen build profile through preflight → cook → smoke → size-budget unattended, skipping the cook when git HEAD is unchanged since the last build. See [architecture/runtime-patterns.md §Server-side scheduler](architecture/runtime-patterns.md).
- **2026-05-26** — One-Shot Authoring: autonomous catalog-row production via gap-analysis → LLM proposal → step loop. See [architecture/ui-shell.md §8](architecture/ui-shell.md) and [catalog/AUTHORING.md §Alternative](catalog/AUTHORING.md).
