/**
 * `@pof-std/engine-trial` - the 3D executor trial's probe harness (Node side). `runMatrix` runs every
 * registered executor (`harness/registry.ts`) against the probe scene in a sandboxed game frame across
 * browsers and graphics APIs; `phaseCheck` and `toMarkdown` read the resulting `pof.trial-probe/1` report.
 * Phase 2's run (`runPhase2Matrix`), its report as the namespace `phase2Report` (`pof.trial-phase2/1`, its own
 * `phaseCheck` and `phase2Markdown`) and the download sizes (`measureSizes`) are exported beside them.
 */
export * from './report.ts';
export * from './matrix.ts';
export * from './envProbes.ts';
export * from './server.ts';
export * from './coverage.ts';
export * as phase2Report from './phase2Report.ts';
export * from './phase2Run.ts';
export * from './sizes.ts';
