/**
 * `@pof-std/engine-stream`: the runtime that draws a cooked world through an executor (3D trial, phase 2).
 * The modules arrive task by task; see docs/superpowers/plans/2026-12-19-poof-3d-trial-phase2-static-renderers.md.
 * `decodeWorker.ts` is a worker entry, not exported here.
 */
export type * from './trace.ts';
export * from './targets.ts';
export * from './codec.ts';
export * from './decodeService.ts';
export * from './chunks.ts';
export * from './testing.ts';
export * from './memoryLedger.ts';
export * from './residency.ts';
export * from './binder.ts';
export * from './planner.ts';
export * from './lighting.ts';
export * from './shadowPlanner.ts';
export * from './pipeline.ts';
export * from './wanted.ts';
export * from './runtime.ts';
