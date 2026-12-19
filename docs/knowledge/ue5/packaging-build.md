# Packaging and build: cook flags, pitfalls, preflight, smoke, size budgets

Harvested from the legacy packaging views in `src/components/modules/game-systems/` (CookSettingsPanel, CookProgress,
BuildConfigSelector, PreflightPanel, SmokeTest, NightlyBuildScheduler, BuildHistoryDashboard, GateNotifySettings). Sources are cited
at commit `4c2bf1b4f`. `GS/` = `src/components/modules/game-systems/`.

**Most of the numbers live in `src/lib/packaging/**`, and that code stays live.** It backs the `/api/packaging/*` routes, which
pof-mcp's packaging tools call (for example `pof_package_preflight`). The lib-side citations below are pointers, so read the live
file. The UI-side citations are the only record of the explanatory text.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Cook settings → BuildCookRun

1. **[UE] Flag mapping.** An empty map list cooks every map. (`GS/CookSettingsPanel.tsx:111-182`, `src/lib/packaging/uat-command-generator.ts:30-37`)

   | Setting | BuildCookRun flag |
   |---|---|
   | usePak | `-pak` |
   | compressPak | `-compressed` |
   | encryptPak | `-encryptpakindex` (encrypts the pak index) |
   | IoStore | `-iostore` |
   | iterative cook | `-iterativecooking` |
   | cook-on-the-fly (Development only) | `-cookonthefly` |
   | maps | `-map=Map1+Map2` |
2. **[UE] Pitfall: BuildCookRun has no texture-compression argument.** Compression comes from the platform TextureFormat in
   `Config/DefaultEngine.ini` and from each texture asset's settings. (`CookSettingsPanel.tsx:158-165`, `uat-command-generator.ts:38-45`)
3. **[UE] Pitfall: there is no `-disableplugin` flag.** Disable a plugin in the `.uproject` Plugins array or in the target rules'
   `DisablePlugins`. (`CookSettingsPanel.tsx:193-200`, `uat-command-generator.ts:46-53`)
4. **[UE] Pitfall: the texture streaming pool is not a cook argument.** It is the runtime cvar `r.Streaming.PoolSize`, set in
   DefaultEngine.ini or a Device Profile (0 means unlimited). (`CookSettingsPanel.tsx:205-218`, `uat-command-generator.ts:54-61`)
5. **[UE] Build configurations.** Platforms: Win64, Linux, Mac, Android, IOS. (`GS/BuildConfigSelector/constants.ts:8-21`)
   - Development: debug features on, engine not optimised.
   - DebugGame: game code debuggable, engine optimised.
   - Shipping: fully optimised, no debug features.
   - Test: Shipping plus test hooks.
6. **[UE] Phases, in order:** cook, stage, package. (`GS/CookProgress/constants.ts:5-10`)

## Reading cook logs

7. **[N] Classify each line.** Strip zero-count phrases such as "0 error(s)" and "0 warnings" first. Then error, fail, fatal,
   exception, crash or abort means error; warn or deprecated means warning; error wins when both match. RunUAT puts the verbosity
   inline, as in `LogFoo: Error:`. (`GS/CookProgress/helpers.ts:5-25`)
8. **[N] Keep the newest 2000 lines.** The line that killed the cook is near the end. Count facets incrementally and render at most
   once per frame. (`GS/CookProgress/constants.ts:13-18`)
9. **[N] A cook is finished only once its build row is recorded.** A bare done or error event does not count. If the stream drops,
   query the job again, and give up after 3 reattaches that bring nothing new. (`GS/CookProgress/useCookProgress.ts:18-25`,
   `cookJobStream.ts:8-22`)

## Gates around the cook

10. **[UE] Preflight checks** (`GS/PreflightPanel.tsx:54-75,409-450`):
    - Config sanity and the plugin `WITH_EDITOR` audit run automatically.
    - Build verification for Shipping takes minutes.
    - Asset validation runs the DataValidation commandlet, which boots the editor.
    - Build verification for the Editor target is diagnostic only, because the Editor target is never cooked.
11. **[N] Don't call the gate ready until every check that matters for the cook has run.** Otherwise report "N of M run". The map
    check uses the profile's mapsToInclude, or `GameDefaultMap` when the profile cooks all maps.
    (`GS/PreflightPanel.tsx:23-26,64-67,102-110,279-280`)
12. **[N] Package means preflight first.** A failing or unmeasurable gate blocks the cook until the checks run, the operator
    overrides it, or the operator cancels. (`GS/BuildConfigSelector/index.tsx:65-69`, `PreflightGateBlock.tsx:35-63`)
13. **[N] Smoke test after a successful cook.** Launch the staged exe and watch it for about 25 s. If it does not survive, re-record
    the build as failed: the cook passed but the exe did not run. With no recorded build row there is nothing to smoke-test.
    (`GS/SmokeTest.tsx:10-12,37,103-128,176`)
14. **[N] Nightly chain:** preflight, cook, smoke, size budget, skipped when nothing has changed. It is off by default; the default
    time is 02:00 (strict 24-hour HH:MM), and an empty day list means every day. (`GS/NightlyBuildScheduler.tsx:41-44,230-236`,
    `src/lib/packaging/build-scheduler.ts:24-28`)
15. **[N] Package size budgets.** Win64 and Linux 5 GiB, Mac 8 GiB, Android and iOS 4 GiB. Each allows 10 % growth per build. If the
    budget config cannot be read, fall back to these defaults so the check still fails closed. (`GS/BuildHistoryDashboard/TrendsTab.tsx:31,43`,
    `src/lib/packaging/size-verdict.ts:103-107`)
16. **[N] Pitfall: a per-build growth allowance compounds.** Many small steps each pass, and only the absolute budget stops the
    creep. Compare size deltas only within one platform. (`TrendsTab.tsx:97-99`, `GS/SizeTrendChart.tsx:86-87`)
17. **[N] Gate alerts** go to Slack, Discord or a generic JSON webhook. Choose one of three modes: all changes, failures, or
    regressions only. (`GS/GateNotifySettings.tsx:15-31`)
