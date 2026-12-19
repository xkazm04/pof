/**
 * `@pof-std/engine-trial` - the 3D executor trial's probe harness (Node side). `runMatrix` runs every
 * registered executor (`harness/registry.ts`) against the probe scene in a sandboxed game frame across
 * browsers and graphics APIs; `phaseCheck` and `toMarkdown` read the resulting `pof.trial-probe/1` report.
 */
export * from './report.ts';
export * from './matrix.ts';
export * from './envProbes.ts';
export * from './server.ts';
export * from './coverage.ts';
