/**
 * Poof's own renderer behind the render boundary. This file only routes: `init` picks the backend from `api`
 * (`webgl2` or `webgpu`). The render world is held here, backend-neutral, so it accepts world batches before and
 * across backends.
 */
import { createRenderWorld } from '@pof-std/engine-render3d';
import type { Capture, Executor, ExecutorInit, ExecutorStats, FrameRequest, InitResult, RenderWorld } from '@pof-std/engine-render3d';
import { createGlExecutor } from './gl/glExecutor.ts';
import { createGpuExecutor } from './gpu/gpuExecutor.ts';

const CAPACITY = 16384;

export function createPoofExecutor(): Executor {
  const world: RenderWorld = createRenderWorld(CAPACITY);
  let backend: Executor | undefined;

  return {
    async init(o: ExecutorInit): Promise<InitResult> {
      backend?.destroy();
      backend = undefined;
      if (o.api !== 'webgl2' && o.api !== 'webgpu') {
        return { ok: false, reason: 'api-unavailable', detail: `poof draws api 'webgl2' and 'webgpu', not '${o.api}'` };
      }
      const next = o.api === 'webgpu' ? createGpuExecutor(world) : createGlExecutor(world);
      const r = await next.init(o);
      if (r.ok) backend = next;
      return r;
    },

    async applyResources(b) {
      if (!backend) return { ok: false, reason: 'failed', detail: 'init has not succeeded' };
      return backend.applyResources(b);
    },

    applyWorld: (b) => world.apply(b),

    render: (f: FrameRequest) => (backend ? backend.render(f) : { drawn: false }),

    async capture(f: FrameRequest): Promise<Capture> {
      if (!backend) throw new Error('capture before a successful init');
      return backend.capture(f);
    },

    stats(): ExecutorStats {
      if (backend) return backend.stats();
      return {
        drawCalls: 0, triangles: 0, instances: 0, skippedInstances: 0, resourceBytes: {},
        appliedRevision: world.revision(), appliedResourceSeq: 0,
      };
    },

    isLost: () => backend?.isLost() ?? false,

    destroy() {
      backend?.destroy();
      backend = undefined;
    },
  };
}
