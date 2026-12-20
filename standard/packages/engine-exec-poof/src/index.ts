/**
 * Poof's own renderer behind the render boundary. This file only routes and keeps the lifecycle: `init` picks the
 * backend from `api` (`webgl2` or `webgpu`) and gives it a fresh render world of `capacity`; until a backend has
 * initialised, and after `destroy`, every other method fails with `executor is not initialised`.
 *
 * `ExecutorInit.presentSamples` is the contract's presentation option (Task 12; measured as an experiment in Task 10b),
 * 1 by default: 4 draws `render` with 4x multisampling, resolved to the canvas, on WebGPU by multisampled targets and
 * on WebGL2 by the context's own `antialias` (the browser picks the count; `info.presentSamples` says what it granted).
 * `capture` is never multisampled (an entity id cannot be resolved).
 */
import { DEFAULT_EXECUTOR_CAPACITY, createRenderWorld, notInitialised } from '@pof-std/engine-render3d';
import type { Capture, Executor, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld } from '@pof-std/engine-render3d';
import { createGlExecutor } from './gl/glExecutor.ts';
import { createGpuExecutor } from './gpu/gpuExecutor.ts';

/** Nothing to choose at construction: the presentation option is `ExecutorInit.presentSamples`. Kept for callers that pass one. */
export type PoofOptions = Record<string, never>;

export function createPoofExecutor(_options: PoofOptions = {}): Executor {
  let backend: Executor | undefined;

  const live = (): Executor => {
    if (!backend) throw notInitialised();
    return backend;
  };

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (backend) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      if (o.api !== 'webgl2' && o.api !== 'webgpu') {
        return { ok: false, reason: 'api-unavailable', detail: `poof draws api 'webgl2' and 'webgpu', not '${o.api}'` };
      }
      const samples = o.presentSamples ?? 1;
      if (samples !== 1 && samples !== 4) return { ok: false, reason: 'init-failed', detail: `presentSamples must be 1 or 4, not ${String(samples)}` };
      let world: RenderWorld;
      try {
        world = createRenderWorld(o.capacity ?? DEFAULT_EXECUTOR_CAPACITY);
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `capacity: ${e instanceof Error ? e.message : String(e)}` };
      }
      const next = o.api === 'webgpu' ? createGpuExecutor(world, samples) : createGlExecutor(world, samples);
      const r = await next.init(o);
      if (r.ok) backend = next;
      return r;
    },

    applyResources: async (b) => live().applyResources(b),
    applyWorld: (b) => live().applyWorld(b),
    // Both backends skin (`capabilities.skinning`): poses go to the one initialised.
    applyPoses: (b) => live().applyPoses!(b),
    render: (f: FrameRequest) => live().render(f),
    capture: async (f: FrameRequest): Promise<Capture> => live().capture(f),
    stats: (): ExecutorStats => live().stats(),
    isLost: () => live().isLost(),
    forceLoss: () => live().forceLoss(),

    destroy() {
      const b = backend;
      backend = undefined;
      b?.destroy();
    },
  };
}
