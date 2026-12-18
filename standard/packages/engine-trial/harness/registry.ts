/**
 * The one place executors are registered for the probe. An id absent here is reported `not-built`, and so is a
 * registered executor whose factory throws `NotBuiltError` (the wgpu kernel before `npm run trial:kernel`).
 * Tasks 6 to 9 each add one line.
 */
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import { createPlayCanvasExecutor } from '@pof-std/engine-exec-playcanvas';
import { createPoofExecutor } from '@pof-std/engine-exec-poof';
import { createWgpuExecutor } from '@pof-std/engine-exec-wgpu';
import type { Executor, ExecutorId } from '@pof-std/engine-render3d';

/** Thrown by a factory whose executor exists but whose build output is missing; the probe reports `not-built`. */
export class NotBuiltError extends Error {
  override name = 'NotBuiltError';
}

export const EXECUTORS: Partial<Record<ExecutorId, () => Promise<Executor>>> = {
  cpu: async () => createCpuExecutor(),
  poof: async () => createPoofExecutor(),
  playcanvas: async () => createPlayCanvasExecutor(),
  wgpu: async () => {
    // The server serves standard/kernels/poof-kernel/pkg/ at /kernel/; it answers 404 until the kernel is built.
    const glueUrl = new URL('/kernel/poof_kernel.js', location.href).href;
    const wasmUrl = new URL('/kernel/poof_kernel_bg.wasm', location.href).href;
    const built = await Promise.all([glueUrl, wasmUrl].map((u) => fetch(u, { method: 'HEAD' }).then((r) => r.ok, () => false)));
    if (built.includes(false)) throw new NotBuiltError('kernel not built: run npm run trial:kernel');
    return createWgpuExecutor({ glueUrl, wasmUrl });
  },
};
