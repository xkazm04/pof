/**
 * The one door to a headless Blender process (server-only). Every file job (finish, split, views,
 * FBX convert) spawns through here, so the machine runs at most {@link MAX_BLENDER_RUNS} at once.
 *
 * One bake can take many GB of memory, and each request used to start its own process: ten
 * requests started ten. A run past the limit waits its turn (`process-lane.ts`). Its time limit
 * starts when it starts, so waiting never turns into a timeout.
 */
import { runLocalProcess, type ProcessOutcome } from '@/lib/visual-gen/local-process';
import { runInLane } from '@/lib/visual-gen/process-lane';

export const MAX_BLENDER_RUNS = 2;

export function runBlenderProcess(cmd: string, args: string[], timeoutMs: number): Promise<ProcessOutcome> {
  return runInLane('blender', MAX_BLENDER_RUNS, () => runLocalProcess(cmd, args, { timeoutMs }));
}
