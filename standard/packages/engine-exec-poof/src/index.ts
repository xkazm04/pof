/**
 * Poof's own renderer behind the render boundary. This file only routes and keeps the lifecycle: `init` picks the
 * backend from `api` (`webgl2` or `webgpu`) and gives it a fresh render world of `capacity`; until a backend has
 * initialised, and after `destroy`, every other method fails with `executor is not initialised`.
 *
 * `PoofOptions.presentSamples` is an experiment (phase 3 Task 10b, the MSAA measurement), off by default: 4 draws
 * `render` on WebGPU with 4x multisampling, resolved to the canvas. `capture` is never multisampled (an entity id
 * cannot be resolved), and the WebGL2 backend ignores the option.
 */
import { DEFAULT_EXECUTOR_CAPACITY, createRenderWorld, notInitialised } from '@pof-std/engine-render3d';
import type { Capture, Executor, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld } from '@pof-std/engine-render3d';
import { createGlExecutor } from './gl/glExecutor.ts';
import { createGpuExecutor } from './gpu/gpuExecutor.ts';

export interface PoofOptions {
  /** Samples per pixel of `render` on WebGPU: 1 (the default) or 4. An experiment; see the file comment. */
  presentSamples?: 1 | 4;
}

export function createPoofExecutor(options: PoofOptions = {}): Executor {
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
      let world: RenderWorld;
      try {
        world = createRenderWorld(o.capacity ?? DEFAULT_EXECUTOR_CAPACITY);
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `capacity: ${e instanceof Error ? e.message : String(e)}` };
      }
      const next = o.api === 'webgpu' ? createGpuExecutor(world, options.presentSamples ?? 1) : createGlExecutor(world);
      const r = await next.init(o);
      if (r.ok) backend = next;
      return r;
    },

    applyResources: async (b) => live().applyResources(b),
    applyWorld: (b) => live().applyWorld(b),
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
