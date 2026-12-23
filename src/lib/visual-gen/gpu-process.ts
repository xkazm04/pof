/**
 * The one door to a local model that needs the graphics card (server-only): TripoSR, Hunyuan3D,
 * TRELLIS.2, ARDY and SkinTokens. One run at a time. They need 6 to 24 GB of video memory each,
 * and every request used to start its own process, so two of them could meet on one card and
 * both fail for want of memory.
 *
 * A run's time limit starts when it starts, so waiting never turns into a timeout, and `waitedMs`
 * keeps the wait out of the reported generation time. Headless Blender has its own line
 * (`blender-process.ts`); a cloud generator needs none.
 */
import { runLocalProcess, type ProcessOutcome } from '@/lib/visual-gen/local-process';
import { runInLane, type OnWaiting } from '@/lib/visual-gen/process-lane';

export const MAX_GPU_RUNS = 1;

/** What a job says while its run waits. */
export const GPU_WAITING = 'Waiting for the graphics card. Another local generation is running, and this one starts when it ends.';

type GpuRun = (
  cmd: string, args: string[], timeoutMs: number, env?: Record<string, string | undefined>, cwd?: string,
) => Promise<ProcessOutcome>;

/** A runner's spawn function that takes its turn at the card and tells `onWaiting` about it. */
export function gpuRun(onWaiting?: OnWaiting): GpuRun {
  return async (cmd, args, timeoutMs, env, cwd) => {
    const asked = Date.now();
    let waitedMs = 0;
    let waited = false;
    const outcome = await runInLane('gpu', MAX_GPU_RUNS, () => {
      if (waited) waitedMs = Date.now() - asked;
      return runLocalProcess(cmd, args, { timeoutMs, env, cwd });
    }, (waiting) => { waited = true; onWaiting?.(waiting); });
    return waited ? { ...outcome, waitedMs } : outcome;
  };
}
