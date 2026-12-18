/**
 * The one place executors are registered for the probe. An id absent here is reported `not-built`.
 * Tasks 6 to 9 each add one line.
 */
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import type { Executor, ExecutorId } from '@pof-std/engine-render3d';

export const EXECUTORS: Partial<Record<ExecutorId, () => Promise<Executor>>> = {
  cpu: async () => createCpuExecutor(),
};
