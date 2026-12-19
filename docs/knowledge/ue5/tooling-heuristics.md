# Production-tooling heuristics from legacy-only libs (planner, health, insights)

These are not UE rules. They are the scoring formulas that the legacy feature-matrix and evaluator dashboards used to rank and
describe work. The libs below are legacy-only (their only importers are under `src/components/modules/**` or other legacy-only
libs), so this page keeps the numbers recoverable. Engine-neutral production rules belong in the ai-registry; candidates from this
run are in the run's registry leads. Sources are cited at commit `4c2bf1b4f`.

**Still live, not recorded here.** Several evaluator libs are imported by API routes or npm scripts and are not recorded here:

- `deep-eval-*`, `stale-review-plan`, `scan-delta`, `regression-diff`, `finding-collector`, `scan-findings-db`, `scan-reconcile`,
  `git-attribution` and `tab-glossary`, through API routes and types.
- `matrix-freshness`, `scan-sweep-debt` and `review-runner`, through the `kpi:matrix`, `kpi:sweep` and `review:module` scripts.

## Implementation planner (`src/lib/implementation-planner/`, legacy-only)

1. **Effort score.** Add or subtract points for each signal (`effort-estimator.ts:21-116`):

   | Signal | Points |
   |---|---|
   | 3 or more dependencies | +2 |
   | 1-2 dependencies | +1 |
   | 2 or more cross-module (`::`) dependencies | +2 |
   | 1 cross-module dependency | +1 |
   | High-effort category: Replication, Serialization, Streaming, Procedural, PostProcess, Coordination, Migration, Automation, Optimization, Performance | +2 |
   | Low-effort category: Data, Config, Tags, Actions, Debug, Design, Settings | −1 |
   | First complexity keyword in the text: multi-phase, replicated, serializ, procedural, async, thread, pipeline, framework, subsystem | +1 |
   | First simple keyword in the text: configure, setup, data asset, enum, settings, placeholder, basic, simple | −1 |
   | Description longer than 80 characters | +1 |
2. **Score to effort level.** If the module or feature is unknown, use medium (60 min). (`:14-19,53-60,119-123`)

   | Score | Level | Minutes |
   |---|---|---|
   | ≤ 0 | trivial | 15 |
   | 1-2 | small | 30 |
   | 3-4 | medium | 60 |
   | ≥ 5 | large | 120 |
3. **Impact.** impact = 2 × direct unblocks + transitive unblocks. The cascade is a BFS that counts a dependent only once all of its
   dependencies are done or already in the cascade. (`impact-scorer.ts:47-111`)
4. **Plan order.** Group the features that are not done into Kahn topological levels. Within a level, sort by impact (highest first),
   then by key A-Z. A feature counts as done when it is implemented or improved, and it is ready when it has no unmet dependencies.
   Keys are `moduleId::featureName`, split at the first `::`. (`plan-generator.ts:58-124,132-187,206-217`)

## Module health and insights (`src/lib/evaluator/`, legacy-only files)

5. **Combined health.** score = 40 % quality + 30 % dependency health + 20 % coverage + 10 % activity
   (`combined-health.ts:8-14,46-51,117-123`):

   | Component | Formula | If there is no data |
   |---|---|---|
   | Quality | avgQuality / 5 × 100 | 0 (never reviewed) |
   | Dependency health | 100 − blocked / total × 100 | 100 (no features) |
   | Coverage | share of features done × 100 | |
   | Activity | min(100, 10 × sessions) | |

   **When content-judge verdicts exist,** the weights become quality 30 %, judged content 25 %, dependency health 20 %, coverage 15 %
   and activity 10 %. Keep only the newest-rubric verdict for each (catalog, entity, step). (`:59-65,174-200`)
6. **False green.** Raise a discrepancy when matrix quality is 70 or higher but at least one judge verdict fails or the judge average
   is below 70. (`combined-health.ts:80-103`)
7. **Health lifts.** The value of a lift is weight × (100 − current value), priced with the weights the module was scored with. The
   project gain is that value divided by the number of scored modules. (`health-lifts.ts:93-137`)
8. **Insight rules.** Sort by priority (0 is most urgent), then by severity. (`insight-generator.ts:37-224`)

   | Insight | Condition | Severity | Priority |
   |---|---|---|---|
   | Bottleneck | 2 or more blocked, 4 or more dependencies, under 50 % done | critical | 0 |
   | Brittle | 3 or more dependencies, quality under 3 | critical | 1 |
   | Neglected | 1 session or fewer, under 30 % done | warning | 2 |
   | Blocked | 3 or more blocked features | warning | 3 |
   | Low ROI | 5 or more sessions, success under 40 % | warning | 3 |
   | Disconnect | normalised quality and scanner score more than 30 apart | info | 4 |
   | Coverage gap | 5 or more features, under 15 % done, never reviewed | info | 5 |
   | Strong | quality 4 or higher, 70 % or more done | positive | 10 |
9. **Narrated brief.** (`brief-narrator.ts:54-105`)
   - Tone bands: green ≥ 80, steady ≥ 65, watch ≥ 50, risk ≥ 30, critical below 30.
   - Phrase bands: "excellent" ≥ 85, "solid" ≥ 70, "rough edges" ≥ 55, "wobbly" ≥ 40, "at risk" ≥ 25.
   - The weakest dimension is mentioned only when it is below 70.
10. **Scan score.** Start at 100 and subtract 20 per critical, 8 per high, 3 per medium and 1 per low, with a floor of 0. Raise a
    regression alert for a module that gained critical or high findings since the previous scan. A module seen for the first time
    raises nothing. (`scan-report.ts:26-45,120-144`)
11. **Overlap twins.** Classify each pair of features that describe the same thing (`overlap-twins.ts:52-79`):
    - *diverged*: exactly one of the pair is done. Review the lagging one.
    - *unreviewed*
    - *agreed-open*
    - *agreed-done*

    Rank them in that order, then by similarity (highest first).
12. **Batch fix effort.** More than 5 findings is large, more than 2 is medium, otherwise small. Within a batch, order findings from
    critical to low. (`fix-plan-generator.ts:93,161`)
