/**
 * PlayCanvas Engine behind the render boundary. Poof decides what to draw; PlayCanvas's forward renderer draws it.
 * Only this package imports `playcanvas`, and only `src/pcShim.ts` touches its internals (see `SHIM_CALLS`).
 */
export { RELEASE_SOURCES_FEATURE, createPlayCanvasExecutor, type PlayCanvasExecutorOptions } from './pcExecutor.ts';
export { SHIM_CALLS, type ShimCall } from './pcShim.ts';
