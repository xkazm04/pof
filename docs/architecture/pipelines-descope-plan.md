# Decommission plan: the legacy shell and the catalog pipelines

**Status: A0-A2 built 2026-12-19; A3a (legacy UI) and A3b (its backends) deleted 2026-12-22; Track B in progress; Track C waits for the owner.**
**2026-12-23:** [floor-first-scope.md](floor-first-scope.md) replaces Track C (accepted by the owner).
**2026-12-21 (Floor Plan v2 cutover):** the new Floor Plan (`src/components/floor/`) is the cockpit's Overview for every
game at `/` and `/layout?v=cockpit&g=<id>`; the old Floor Plan (`layout-lab/game/floorplan/**`), `/decide`
(`src/app/decide`, `components/decide/**`) and the built-in Blueprint cockpit (`game/blueprint/**`,
`lib/games/blueprint/**`, `/api/games/blueprint/**`, its Cast tab and its `games-overview` gate) are deleted. That
pulls the Blueprint part of C1 forward; the rest of C1 still waits for the owner.
Designed in `/spark legacy-and-blueprint-decommission` (2026-12-19, vault note `Spark/ideas/legacy-and-blueprint-decommission`).
It extends the earlier pipelines-only descope plan, whose measurements are kept below where they still hold.
Every number is a snapshot: re-measure before acting on it, with `scripts/deletion-boundary.mjs`.

## The three layers

| Layer | What it is | Fate |
|---|---|---|
| 1. Legacy shell | `AppShell` + `components/layout/**` + `components/modules/**` (~1,600 files, ~193k lines measured 2026-12-19). Renders only behind `?legacy=1` / `localStorage pof.shell=legacy`. | Harvest know-how, then delete (Track A). |
| 2. Workflow lab | `/layout` lab chrome, Production tab (Catalogs/Matrix/Canon/Baseline), `layout-lab/steps/**`, Studio, one-shot, built-in `gtai` rooms (`game/blueprint` deleted 2026-12-21), `lib/catalog/**`, pipeline APIs + pof-mcp pipeline tools. | Untangle now; retire after the owner tests thoughts (Track C). |
| 3. Floor Plan (+ the Hall) | `src/components/floor/**`, `src/lib/floor/**`, dispatch/thoughts, `lib/games`, `lib/decision-studio` (the old `layout-lab/game/floorplan/**` and `/decide` were replaced by it and deleted 2026-12-21). | The one way of building games; it is the Overview at `/` (Track B). |

**Kept, out of scope:** `/status` (all tabs) and `/story` are frozen for their own redesign sessions (owner, 2026-12-19). Everything
they import stays until those sessions decide what they read. Also kept: `lib/harness` + pof-mcp harness tools, CLI plumbing
(`lib/claude-terminal`, `cli-task.ts`, `lib/prompts` shared parts), the sims libs (`lib/combat`, `lib/economy`, `lib/balance`),
`module-registry.ts`, `feature-definitions.ts` and `evaluator/module-eval-prompts.ts` (harness, pof-mcp and deep-eval read them),
and every API route that pof-mcp (`tools/pof-mcp`) calls over HTTP, whatever happens to its old UI.

## Decisions (owner, 2026-12-19)

- **Timing.** Behaviour-free moves and the Layer 1 deletion happen now. Layer 2 surfaces go only after the owner's thoughts test
  (the 2026-12-19 fleet decision stands).
- **Human surfaces kept:** 3D asset preview (inline in the Floor Plan) and the simulators (one linked page). UE/engine connection
  (bridge strip, `/harness` panel) and spend become agent-only: pof-mcp tools, shown as Floor Plan Tech indicators.
- **Shell.** `/` becomes a game picker plus the Floor Plan of a registered game; a first run lands on "register a game". Lab
  chrome, Studio and Blueprint retire; built-in `gtai` retires in favour of the registered `rtai`.
- **The `pof` sample** (the UE ARPG all pipeline rows belong to) is deleted near the end; it was never functional.
- **Built-in GTAI rooms** fold into Floor Plan rooms: Art rounds into Art, Voice into Sound; Night and Decisions are dropped
  (thoughts and `/decide` replace them); Combat lab joins the simulators page.
- **Ported workflow UX:** the who-picked stamp (AUTO or HUMAN pick plus tool), the stale-evidence chip, the readiness ladder legend.
  Dropped and kept only as written know-how: CandidateGallery, StepFrame, Baseline, CatalogTree, the revision dry-run grade,
  OneShotPanel, the live run log.
- **Know-how.** UE5-specific reference goes to `docs/knowledge/ue5/`, genre templates to `docs/knowledge/genre-templates/`,
  engine-neutral rules to the ai-registry as leads. `standard/knowhow` is not a target: it admits only gate-proven rules.

## Method (registry: software-engineering / dead-code / deletion-protocols)

Every deletion ships with a boundary report from `node scripts/deletion-boundary.mjs --delete <globs>`: files in the set still
reachable from a live root (keep or re-point), files outside it newly unreachable (the closure), tests referencing the set, and API
routes left without callers. The report matches HTTP callers against route URLs, omitting Next.js route groups from those URLs.
One island per change; the change names what it deliberately did NOT delete and why; the undo is
the commit itself. `--dead` lists today's unreachable files and keeps running after the cleanup.

## Track A - now (Layer 1)

- **A0 Boundary tool** - `scripts/deletion-boundary.mjs` (+ fixture test).
- **A1 Move the keepers** (no behaviour change) - `InlineErrorRetry` to `components/ui/`; `ChartPanel`, `DataTable` and the lab
  controls to `layout-lab/ui/`; `GlbViewer` + `GlbPreviewPanel` to `components/ui/three/`; module seed data to `lib/seed-data/`;
  pure types/constants that lib, prompts, hooks and routes import out of `components/modules`; canon profiles to
  `lib/games/canonProfiles.ts` (old path re-exports); `resolveUeRoot`/`ueRootExists` into `lib/games/ueBinding.ts`.
- **A2 Harvest know-how** - `docs/knowledge/ue5/` and `docs/knowledge/genre-templates/`; registry leads.
- **A3a Delete the legacy UI** (one island) - `AppShell`, `components/layout/**`, `components/modules/**`, `components/blender-mcp`,
  legacy-only stores, the `shell-pref` legacy branch. Waits for B1 (the SetupWizard replacement). Component dependencies still to
  resolve first: `SetupWizard` (NewHome), `TestHarnessPanel` (/harness), `visual-gen/asset-viewer` (/3d), `useForgeStore`
  (lab activity), `useBlenderStore` (`lib/blender-mcp/dispatch`), `audioEventCatalogStore` (`hooks/useAudioScene`).
  **Done 2026-12-22.** `/` renders the lab only (no `?legacy=1`, no SetupWizard gate: games come from the registry).
  Cut first: the /harness "UE tests" tab, the forge lane of the activity chip, the six `/3d` viewer files (moved to
  `components/studio-3d/viewer/`), `feedModel`/`types` (moved to `lib/activity-feed/`). Then deleted everything the
  boundary tool showed newly dead against the base commit: 1,892 source files plus the 58 legacy files that were already
  dead, 1,290 test files that tested them (1,955 source files in all), 14 e2e specs and 2 e2e helpers that drove the legacy sidebar. Kept on
  purpose although now unreferenced: `lib/combat/**`, `lib/economy/**`, `lib/balance/**`, `lib/math-utils.ts`,
  `lib/ability/damage-formula.ts` (the simulator logic B3's `/sim` page will use). Undo: revert the A3a commit.
- **A3b Delete the legacy backends** (one island) - routes whose only callers died in A3a (30 measured after A3a, 2026-12-22: `node scripts/deletion-boundary.mjs --dead` lists them under routes-without-caller), their
  newly unreachable libs and db files (`audio-scene-db`, `evaluator-results-db` expected), the `/harness` and `/3d` pages. Tables
  are exported to JSON under `~/.pof/archive/` before any drop.

  **Done 2026-12-22.** Deleted 30 routes (the 28 caller-less ones plus `blender-mcp/object` and `blender-mcp/screenshot`,
  whose only caller died with them), the `/harness` page and `components/harness/**`, and the 72 libs, types and db
  modules that only they used. Kept although the boundary tool listed them: `/api/audio-gen` (the gap-loop and
  personal-loop skills call it) and `/api/regression-tracker` (pof-mcp `design.ts` calls it). Kept `/3d`: the inline
  3D preview (B2) is not built yet and the owner kept 3D preview as a human surface; it retires with B2. Tables
  `pattern_library`, `anti_patterns`, `search_index` (fts5) and `search_meta` were exported to
  `~/.pof/archive/a3b-2026-12-22/` and dropped. `audio_scenes` stays (read by `gdd-synthesizer`); `checklist_metadata`
  and `milestone_deadlines` stay (created by `db.ts`, no reader). Undo: revert the A3b commit and re-import the JSON.

## Track B - now (Floor Plan)

- **B1 Shell** - `/` = game picker + Floor Plan (the Floor Plan half done 2026-12-21: the Overview is `FloorApp` for every
  game); register-a-game first run; `/decide` is deleted (the Hall replaced it), so it never enters `lib/shell/surfaces.ts`;
  `/layout` keeps the lab untouched until C1 as the fallback.
- **B2 3D inline** - DEFERRED 2026-12-22 (owner): the Floor Plan's `MediaItem` knows image, gif and audio only, Castra has no
  `.glb` and GTAI two dev prototypes, so the slot would render nothing. `/3d` stays (the only viewer of the app's
  `generated/meshes`) until a Floor Plan game produces meshes; then a `model` media type + `GlbViewer` in the record view.
- **B3 Combat lab page** - DONE 2026-12-22, re-scoped by the owner: `/sim?g=<game>&from=<room>` is the game's OWN combat lab
  (`src/components/sim/`, ported from the lab's combat room: measured and designed time to kill, the weapons / melee /
  enemies / powers tables, arena stations and sessions), in Floor Plan tokens. The generic ARPG combat and economy
  simulators know no registered game, so they get no page; agents keep them as MCP tools. Opened from a "Combat lab" door
  in the rail of a room the combat lab's tables built (Enemies, Abilities). `GET /api/games/<id>/combat-lab` now accepts
  a registered id that shares a built-in game's folder (`combatLabGameId`: `rtai` reads `gtai`'s lab).
- **B4 Provenance + ladder** - DONE 2026-12-22, re-scoped by the owner: the R0-R5 readiness ladder is computed only for
  the `pof` sample's pipeline catalogs, so the legend is the DECISION ladder every registered game has. Pick stamp from
  `decided_by` (an agent is "recorded by", never "picked"), stale chip when a check predates the decision's last
  rewording, both on the Hall and the decision page (`docs/architecture/floor-plan.md`).
- **B5 Fold the GTAI rooms** - Art and Voice into Art and Sound hall levels (Voice after the in-flight casting work lands).

## Track C - after the owner's go

- **C1 Retire the lab** - Production tab, `steps/**`, Blueprint + `lib/games/blueprint` (done 2026-12-21), Studio + `lib/studio`, one-shot (6 routes +
  `lib/one-shot`), `LabBridgeStrip`, LayoutLab chrome, built-in `gtai`, `/layout` redirects to `/`; the e2e walker, the
  `pipeline-e2e-coverage` / `pipeline-spec-linter` / `pipeline-produce-accept` guards and CLAUDE.md Rule 5 rewritten together;
  marketplace `apps/marketplace/src/content/facts.ts` legacy-pipeline facts.
- **C2 Retire the pipeline API and MCP** - the 9 pof-mcp pipeline tools, the drain runner, and the `/api/catalog/*` (6 routes) and
  `/api/pipeline*` (18 routes) that `/status` does not read.
- **C3 Catalog library and docs** - BLOCKED on the `/status` redesign: `lib/catalog/{pipelines,reference,acceptance checkers,
  seed-*,...}`, `scripts/gen-pipeline-registry.mjs`, `docs/catalog/`, `docs/features/`, `.claude/rules/catalog-pipeline.md`.
- **C4 Data and the `pof` sample** - BLOCKED on the `/status` redesign (its pipelines tab shows the sample's rows): export
  `pipeline_artifacts` and `catalog_entities` to `~/.pof/archive/`, drop them, delete the sample game.

## Corrections to the earlier pipelines-only plan (measured 2026-12-19 at 4c2bf1b4f)

- **`src/lib/status` is NOT retired.** `lib/games/blueprint/server/{production,reviews}.ts`, `game/blueprint/Evidence.tsx`,
  `lib/craft`, `lib/judge`, `lib/evaluator`, `lib/prompt-evolution`, `lib/test-gate-runner` and four API routes import it, and
  `/status` is kept. Only `StatusDashboard` would have gone, and `/status` now stays whole.
- `/api/catalog` has 6 routes (not 7); `/api/one-shot` has 6 (not 2).
- Keepers imported `steps/shared/{ChartPanel,DataTable,GlbViewer,GlbPreviewPanel}` and `steps/controls` - moved by A1.
- `lib/games` (blueprint server, intake, registry, ueBinding), `lib/{dispatch,decision-studio,game-status,council}` and
  `app/api/games/[gameId]/{intake,quests,story}` import `lib/catalog` (canon, seed, sections, pipeline-registry, contracts,
  ueStaticCheckers, judgeBridge, catalog-db): C3 must re-home each before the library goes.

## What moves into thoughts (unchanged from the pipelines-only plan)

As principle: the truth ladder L0-L4 with pending vs deferred; the server grades, never the producer; human pick checkpoints
before expensive work; provenance per item; gallery history with an AUTO/HUMAN stamp; bounded sibling context.
As code: `catalog/acceptance/{types,combinators,deferred}.ts` -> an item-check helper used by `submitPart`;
`judge/siblingContext.ts` -> the runner's earlier-parts projection; the `contracts` disk-is-truth pattern -> the rule for thought
items that point at game files (the GTAI quest ledger keeps working until quests run as `quest` thoughts).

## Usage evidence for the pipelines (measured 2026-12-19)

`pipeline_artifacts` (806 rows; months are of the last write): 2026-07 126, 2026-08 251, 2026-09 414, 2026-10 10, 2026-11 5, 2026-12 0.
Real-game rows: 5 (`contracts / gtai-collect-call`, 2026-11-02); every other row belongs to the built-in `pof` sample.
Studio: 1 thread ever (2026-12-13).

## Risks

- **GTAI quests.** `/gta --quest` calls `POST /api/games/gtai/quests/sync`; `contracts` retires only after quests run as thoughts.
- **UE projects.** The UE sample and the Jedi/Star Wars streams were built through pipelines; their UE content stays, L3/L4 drains stop.
- **Shared plumbing.** `cli-task.ts`, `module-registry.ts`, `lib/prompts` and `layout-lab/{ui,theme}` reach far beyond both layers;
  delete only what a boundary report proves dead.
- **The e2e walker** is CLAUDE.md Rule 5; removing it without editing CLAUDE.md leaves a rule nobody can follow.
