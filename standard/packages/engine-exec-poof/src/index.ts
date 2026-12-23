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
import { DEFAULT_EXECUTOR_CAPACITY, DESTROYED_IN_INIT, INITIALISING, createRenderWorld, notInitialised, presentSamplesViolation } from '@pof-std/engine-render3d';
import type { Capture, Executor, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld } from '@pof-std/engine-render3d';
import { createGlExecutor } from './gl/glExecutor.ts';
import { createGpuExecutor } from './gpu/gpuExecutor.ts';

export interface PoofOptions {
  /** Optional flat backdrop in display sRGB, with each component in
   * [0,1]. It replaces the visible sky only. Lighting stays on the
   * frame, so the sky still illuminates geometry and reflections. */
  skyClear?: readonly [number, number, number];
  /** Show the inside of skinned garments in every view. Static surfaces
   * keep back face culling. Shadow casters already use both sides. */
  doubleSidedSkin?: boolean;
}

export function createPoofExecutor(options: PoofOptions = {}): Executor {
  const { skyClear, doubleSidedSkin = false } = options;
  let backend: Executor | undefined;
  /** The backend whose `init` has not settled: a second `init` is refused meanwhile, and `destroy` ends it. */
  let starting: Executor | undefined;

  const live = (): Executor => {
    if (!backend) throw notInitialised();
    return backend;
  };

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      if (backend) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      if (starting) return { ok: false, reason: 'init-failed', detail: INITIALISING };
      if (o.api !== 'webgl2' && o.api !== 'webgpu') {
        return { ok: false, reason: 'api-unavailable', detail: `poof draws api 'webgl2' and 'webgpu', not '${o.api}'` };
      }
      if (skyClear !== undefined && (!Array.isArray(skyClear) || skyClear.length !== 3 ||
        ![0, 1, 2].every(i => Number.isFinite(skyClear[i]) && skyClear[i] >= 0 && skyClear[i] <= 1))) {
        return { ok: false, reason: 'init-failed', detail: 'skyClear needs three display values between 0 and 1' };
      }
      const badSamples = presentSamplesViolation(o.presentSamples);
      if (badSamples !== undefined) return { ok: false, reason: 'init-failed', detail: badSamples };
      const samples = o.presentSamples ?? 1;
      let world: RenderWorld;
      try {
        world = createRenderWorld(o.capacity ?? DEFAULT_EXECUTOR_CAPACITY);
      } catch (e) {
        return { ok: false, reason: 'init-failed', detail: `capacity: ${e instanceof Error ? e.message : String(e)}` };
      }
      const clear: [number, number, number, number] | undefined = skyClear ? [skyClear[0], skyClear[1], skyClear[2], 1] : undefined;
      const next = o.api === 'webgpu' ? createGpuExecutor(world, samples, clear, doubleSidedSkin) : createGlExecutor(world, samples, clear, doubleSidedSkin);
      starting = next;
      let ended = true;
      let r: InitResult;
      try {
        r = await next.init(o);
      } finally {
        ended = starting !== next;
        if (!ended) starting = undefined;
      }
      if (ended) {
        next.destroy();
        return { ok: false, reason: 'init-failed', detail: DESTROYED_IN_INIT };
      }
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
      const b = backend ?? starting;
      backend = undefined;
      starting = undefined;
      b?.destroy();
    },
  };
}
