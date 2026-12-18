/**
 * The only door to PlayCanvas internals. Everything else in this package uses PlayCanvas's public API (the
 * members its type declarations expose without an underscore). Each function here reads or calls something that
 * is not public, and `SHIM_CALLS` lists it with why it is needed and what it risks, so a PlayCanvas upgrade
 * knows exactly what to re-check. The pinned version is `playcanvas@2.25.0`.
 */
import type { Layer } from 'playcanvas';

export interface ShimCall {
  name: string;
  why: string;
  risk: string;
}

export const SHIM_CALLS: readonly ShimCall[] = [
  {
    name: 'layerForwardDrawCalls',
    why:
      'stats().drawCalls must be the GPU draw calls of the last colour pass as PlayCanvas actually issued them. ' +
      'The forward renderer counts them per layer in Layer._forwardDrawCalls (reset each frame in ' +
      'Renderer.updateLayerComposition, incremented in ForwardRenderer.renderForwardLayer per device.draw); the ' +
      'public API exposes no per-pass draw count (AppStats only updates inside the application tick, which this ' +
      'executor never runs).',
    risk:
      'Underscore field with no compatibility promise: it may be renamed, moved or stop counting instanced draws ' +
      'in a later PlayCanvas. A missing field is reported by returning undefined, never a guessed number.',
  },
];

/** Draw calls the forward renderer issued for `layer` in the last frame, or undefined if PlayCanvas no longer counts them. */
export function layerForwardDrawCalls(layer: Layer): number | undefined {
  const n = (layer as unknown as { _forwardDrawCalls?: unknown })._forwardDrawCalls;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}
