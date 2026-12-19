# Performance profiling: triage thresholds, scoring, A/B perf gate

Harvested from `src/lib/profiling/**`. Sources are cited at commit `4c2bf1b4f`. `PR/` = `src/lib/profiling/`.

**Liveness.** `src/app/api/performance-profiling/route.ts` imports every file in the folder. The only other importer is the legacy
`stores/performanceProfilingStore.ts`. This page records the thresholds in case the route goes with the legacy shell.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral. The thresholds are engine-neutral. The suggested fixes, such as tick
intervals, pooling and `r.` cvars, are UE practice.

## Triage rules (`PR/triage-engine.ts`)

1. **[UE] Tick rate.** Flag actors that tick at 60 Hz or faster with more than 5 instances. Skip actors whose total tick time is
   under 0.1 ms. Estimated saving = tickMs × (1 − target / current). (`:64-135`)

| Actor class | Target rate | Severity |
|---|---|---|
| Enemy, AIController | 10 Hz | critical if saving > 1 ms, high if > 0.3 ms, else medium |
| VFX, Projectile, DamageNumber | 30 Hz, only if saving > 0.05 ms | high if > 0.5 ms |
| WorldItem, LootContainer, Interactable | 5 Hz, only if saving > 0.02 ms | – |

2. **[N] Thread budgets.** Game or render thread above 70 % of the frame budget is high, and above 100 % is critical; the estimate
   assumes it can come down to 50 %. GPU above 80 % is high or critical; the estimate assumes 60 %. (`:147-196`)
3. **[N] Budget hit rate.** Below 90 % is high and below 60 % is critical. The target is 95 %. (`:199-213`)
4. **[N] Draw calls.** Above 2000 is high and above 3000 is critical. Saving ≈ (dc − 1500) × 0.005 ms. (`:227-242`)
5. **[N] Memory.** A category that peaks above 500 MB is medium, and above 1000 MB is high. Allocation above 5 MB/s is medium
   because it means GC pressure. (`:257-290`)
6. **[N] GC pause.** A maximum pause above 3 ms is medium, above 5 ms high and above 8 ms critical. Saving ≈ max − 2 ms. (`:304-319`)
7. **[UE] UI ticking.** Flag Widget, HUD and Tooltip classes that average more than 0.1 ms per tick at 30 Hz or faster. Above
   0.3 ms is high. Assume 90 % can be saved by switching to event-driven updates. (`:329-349`)
8. **[UE] Pooling.** Flag Projectile, VFX, DamageNumber and WorldItem classes with more than 10 instances, high above 30.
   Saving ≈ 0.02 × count. Suggested pool size = min(2 × count, 100). (`:360-383`)
9. **[N] Overall score.** Start at 100, subtract the five penalties below, and floor the result at 0. (`:391-411,39-49,428-436`)
   - min(30, 3 × (avgFrame − budget))
   - min(20, 0.5 × (95 − hitRate))
   - min(15, 2 × (gc − 3))
   - min(15, 0.005 × (dc − 2000))
   - min(10, 0.005 × (memMB − 2000))

   Deduplicate findings by id, keeping the larger saving, then keep the top 15 by saving.
10. **[N] Bottleneck.** The slowest of game thread, render thread and GPU is the bottleneck when it is more than 1.3× the next
    slowest. Otherwise the frame is "balanced". (`:413-424`)

## Import and comparison

11. **[N] CSV import defaults.** (`PR/csv-parser.ts:85,246,304,310,336`)
    - Budget 16.67 ms. Assume 60 Hz ticks when the file gives no rate.
    - p99 = sorted[floor(n × 0.99)].
    - Hit rate = share of frames at or under budget.
    - A third numeric column above 10 is a call count.
12. **[N] Session compare.** (`PR/session-compare.ts:23-38,105-182`)
    - Compare 11 metrics, each with a declared better direction.
    - A delta within 1 % of the larger magnitude is noise and gets no verdict.
    - Different frame budgets make the sessions not comparable, and budget-relative metrics get no verdict.
    - Pair findings by id. Realised saving = sum of the resolved findings' savings.
13. **[N] Perf gate with an A/A noise floor.** (`PR/perf-capture.ts:184-254,261-262`)
    - Each side needs at least 3 runs of at least 300 frames.
    - Gate p50 and p95.
    - Tolerance = max(0.1 ms, 5 % of baseline).
    - **Fail** when the effect exceeds both the spread and the tolerance.
    - **Pass** when effect + spread stays within tolerance.
    - Anything else is **unverifiable**.
    - If any percentile fails, the gate fails. If any is unverifiable, the gate is unverifiable.
    - A capture window may be off by 2 frames.
