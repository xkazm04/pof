# Pipelines descope plan

**Status: a plan, not started.** The owner's decision (2026-12-19): keep ALL old catalog-pipeline code
until thoughts ([dispatch.md](dispatch.md)) are implemented and the owner has tested them. Retirement
starts only on **the owner's go after testing thoughts on two games**. Until then nothing below is
deleted or hidden. This file is the ready-to-run list for that day; re-measure before running it,
because every number here is a snapshot.

## Why

Thoughts replace the catalog model (a fixed 31-catalog, ~12-step UE ARPG sheet per row) with a
recipe per kind that a game fits to itself, worked by one agent in the game's own worktree and
reviewed by the owner. The old system's ideas are good; most of its code is bound to the UE ARPG
sheet and to Poof's DB as the place content lives.

## Usage evidence (measured 2026-12-19)

`pipeline_artifacts` in `~/.pof/pof.db`, opened `readonly: true, fileMustExist: true`. The table has
only `updated_at` (no creation time), so months are months of the **last write** to a row.

| Month (last write) | Rows | Catalogs |
|---|---|---|
| 2026-07 | 126 | 24 |
| 2026-08 | 251 | 31 |
| 2026-09 | 414 | 32 |
| 2026-10 | 10 | 1 (`input-schemes`, entity `input-gamepad`/`input-kbm`) |
| 2026-11 | 5 | 1 (`contracts`, entity `gtai-collect-call`) |
| 2026-12 | 0 | 0 |

- 806 rows in all: 467 pass, 247 pending, 90 deferred, 2 fail; tiers L0 588, L1 48, L2 108, L3 42, L4 20.
- Largest catalogs: affixes 150, bestiary 150, items 119 (all three last written 2026-09-24/25,
  i.e. seed and batch-drain runs on the Poof ARPG sample, not a shipped game).
- **Real-game rows: 5**, all `contracts / gtai-collect-call` (Plan L0, Guards L0, Council L2,
  Package L2 pass; In-game L3 deferred), written 2026-11-02 by the GTAI quest sync. Every other row
  belongs to the built-in `pof` sample.
- No pipeline row has been written since 2026-11-02.

## Inventory (measured 2026-12-19, `.ts`/`.tsx`/`.mjs` lines in the spark worktree)

| Subsystem | Size | What renders / calls it | Verdict |
|---|---|---|---|
| `src/lib/catalog/**` (all) | 313 files, 70.0k lines | 345 non-test importers | split below |
| ├ `pipelines/` (31 catalogs + generated registry) | 43 files, 21.9k | layout-lab, `/api/catalog/*`, pof-mcp pipeline tools | RETIRE (recipes replace them) |
| ├ `pipelines/contracts/` (GTAI quest mirror) | 5 files | `/api/games/gtai/quests[/sync]`, `/gta --quest` | MIGRATE AS CODE (see below) |
| ├ `acceptance/` | 42 files, 5.4k | step `accept()`, drain, regrade | MIGRATE `types.ts`+`combinators.ts`+`deferred.ts`; RETIRE the checkers |
| ├ `reference/` | 103 files, 31.8k | ARPG reference values for steps | RETIRE (game-specific to the sample) |
| ├ `canon/` | 12 files, 982 | Canon tab; `games/registry.ts` (`DEFAULT_CANON_PROFILE`), floorplan `ProjectFacts` | KEEP `canon/profiles` (move under `lib/games/`), RETIRE the rest |
| ├ `genHistory.ts` | 250 | generative steps' re-roll gallery | RETIRE (Decision Studio rounds cover it) |
| └ `seed-*.ts`, `stepSpec.ts`, `stepPrompt.ts`, `recipe.ts`, ... | rest | lab, seeding | RETIRE |
| `src/lib/judge/` (+ `status/judge-verdicts-db.ts`) | 12 files, 1.7k | strict step judge, evaluator views | MIGRATE AS PRINCIPLE; `siblingContext.ts` AS CODE |
| `src/components/layout-lab/steps/**` | 57 files, 6.6k | Production > Catalogs step views | RETIRE |
| Production tab (`LayoutLab.tsx` Catalogs/Matrix/Canon, `Baseline/`, `Matrix*`, `Canon*`, `CatalogMatrix`/`CatalogTree`, `matrix*.ts`, `one-shot/`) | about 4.1k of layout-lab's 35.1k (plus `steps/`) | `/layout` Production view | RETIRE |
| `src/components/layout-lab/game/**` | 12.9k | **the Floor Plan, Cockpit, decisions, voice** | KEEP (not part of pipelines) |
| `src/lib/one-shot/` | 13 files, 921 (+1.2k UI, 2 routes) | `OneShotPanel` on `/layout` | RETIRE (a thought is the one-shot) |
| `src/lib/status/` + `/status` page | 11 files, 2.8k | `StatusDashboard` (pipeline health map) | RETIRE (the Floor Plan is the status surface) |
| `module-registry.ts` / `feature-definitions.ts` / `evaluator/module-eval-prompts.ts` | 1.3k / 1.2k / 0.5k | module checklists, NBA, evaluator; 75 importers of the registry | KEEP for now (UE module tooling, not catalog pipelines); review separately |
| `src/lib/prompts/` + `cli-task.ts` (TaskFactory) | 19 files 3.1k / 1.1k; 60 importers | every module CLI launch, `useModuleCLI` | KEEP (shared CLI plumbing); retire only `TaskFactory` methods whose callers die |
| `src/lib/harness/` | 24 files, 8.6k; 20 importers | `/harness`, pof-mcp harness tools, UE + Godot gates | KEEP (serves UE/Godot verification, not catalogs) |
| pof-mcp `tools/pipeline.ts` | 205 lines, 9 tools (`pof_list_catalogs`, `pof_list_entities`, `pof_get_pipeline`, `pof_preview_hydrate`, `pof_get_step`, `pof_submit_artifact`, `pof_get_acceptance`, `pof_gate_evidence`, `pof_drain_gates`) | headless pipeline runs | RETIRE with stage 3 |
| e2e walker `e2e/catalog-pipeline-walker.spec.ts` + guards `pipeline-e2e-coverage`, `pipeline-spec-linter`, `pipeline-produce-accept` tests | 123 lines + 3 tests | CLAUDE.md Rule 5 | RETIRE with stage 2 |
| Tests | 348 test files under a `catalog` path, 239 under `layout-lab`, 37 one-shot, 68 `status` (excl. game-status) | | delete with their stage |
| Docs | `docs/catalog/` 11 files, `docs/features/` 34, `.claude/rules/catalog-pipeline.md`, CLAUDE.md "Catalog Pipeline Step Authoring" | | rewrite/delete with stage 4 |

## What moves into thoughts

**As principle** (written into the recipe README, the runner prompt and the review form, no code copied):
1. **The truth ladder** L0-L4 (static, data, packaged, runtime, visual), with **pending vs deferred**:
   pending = not done; deferred = cannot be graded here, always with a reason naming what would grade it.
2. **The server grades, never the producer.** An item's check is run by Poof or by the game's own
   `apply.gates`, never self-reported by the agent.
3. **Human pick checkpoints before expensive work** -> `pick: n` items and `review` gates placed before
   `auto` parts that spend (3D, animation, audio).
4. **Provenance per item**: which tool, which prompt or source, which files.
5. **Gallery history with an AUTO/HUMAN pick stamp** -> Decision Studio rounds record who picked.
6. **Sibling context with a cap** -> a part's agent sees earlier parts' items, bounded.

**As code** (file -> destination):
- `catalog/acceptance/types.ts` + `combinators.ts` + `deferred.ts` -> an item-check helper used by
  `submitPart` (tier, status, reason; combine many checks into one verdict).
- `judge/siblingContext.ts` -> the bounded earlier-parts projection in the runner prompt.
- `catalog/pipelines/contracts/*` disk-is-truth pattern (read derives from the game folder on every
  read; a sync only mirrors) -> the rule for thought items that point at game files. The GTAI quest
  ledger itself keeps working until GTAI quests run as `quest` thoughts.
- `catalog/canon/profiles.ts` -> `src/lib/games/canonProfiles.ts` (the game registry and floorplan
  `ProjectFacts` import it).
- `catalog/acceptance/ueStaticCheckers.ts` `resolveUeRoot`/`ueRootExists` -> `src/lib/games/ueBinding.ts`
  (it imports them today).
- `catalog/genHistory.ts`: not migrated; Decision Studio explorations already keep every round.

## Retirement stages (each lands as one change with its own gate)

Gate for every stage: `npx tsgo --noEmit -p .`, `npm run lint`, `npm run test`, `npm run check:standard`
green; `grep` for the stage's import roots returns nothing outside the deleted set.

1. **Move the keepers.** Canon profiles, UE-root helpers, acceptance types/combinators/deferred,
   sibling context move to their new homes; old paths re-export. No behaviour change. Tests move with them.
2. **Retire the surfaces.** Production tab (Catalogs/Matrix/Canon, Baseline, one-shot panel),
   `layout-lab/steps/**`, `/status` page + `StatusDashboard`, `src/lib/one-shot`, `src/lib/status`
   (except `judge-verdicts-db.ts` if the evaluator still reads it). Delete their tests, the e2e walker,
   `pipeline-e2e-coverage`, `pipeline-spec-linter`, `pipeline-produce-accept`; routes `/api/one-shot/*`.
3. **Retire the pipeline API and MCP.** `/api/catalog/*` (7 routes), `/api/pipeline` and
   `/api/pipeline-artifacts/*` (18 routes; `/api/localization-pipeline` is unrelated and stays), `/api/catalog-entities` once nothing reads it; the 9
   pof-mcp pipeline tools and their group entry; `test-gate-runner/drain*`.
4. **Retire the catalog library and its docs.** `src/lib/catalog/{pipelines,reference,acceptance checkers,seed-*,...}`,
   `scripts/gen-pipeline-registry.mjs` and `npm run gen:pipelines`; `docs/catalog/`, `docs/features/`,
   `.claude/rules/catalog-pipeline.md`, the CLAUDE.md pipeline section; this file's status line.
5. **Data.** Export `pipeline_artifacts` and `catalog_entities` to a JSON file under `~/.pof/archive/`,
   then drop the tables (the 5 GTAI rows are re-derivable from the game folder).

## Risks

- **UE projects.** The Poof UE sample and the Jedi/Star Wars streams were built through pipelines;
  their UE content stays, but L3/L4 drains (`test-gate-runner`) stop. Keep the harness (UE gates).
- **GTAI quests.** `/gta --quest` calls `POST /api/games/gtai/quests/sync`; retire `contracts` only after
  quests run as thoughts, or stage 3 breaks that skill.
- **Marketplace.** `apps/marketplace/src/content/facts.ts` describes "legacy pipelines" and a boss
  pipeline as product facts; rewrite those facts in the same change as stage 2.
- **Shared plumbing.** `cli-task.ts`, `module-registry.ts`, `lib/prompts` and `layout-lab/game/**` are
  imported far beyond pipelines; delete only proven-dead exports.
- **The e2e walker** is a CLAUDE.md rule (Rule 5); removing it without editing CLAUDE.md leaves a rule
  that cannot be followed.
