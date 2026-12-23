/**
 * The one door to a headless Blender process (server-only). Every file job (finish, split, views,
 * FBX convert) spawns through here, so the machine runs at most {@link MAX_BLENDER_RUNS} at once.
 *
 * One bake can take many GB of memory, and each request used to start its own process: ten
 * requests started ten. A run past the limit waits its turn, first come first served. Its time
 * limit starts when it starts, so waiting never turns into a timeout.
 *
 * The queue is module-global, like the job stores, so a dev reload does not open a second one.
 */
import { logger } from '@/lib/logger';
import { runLocalProcess, type ProcessOutcome } from '@/lib/visual-gen/local-process';

export const MAX_BLENDER_RUNS = 2;

interface Lane { running: number; waiting: (() => void)[] }
const g = globalThis as unknown as { pofBlenderLane?: Lane };
const lane: Lane = (g.pofBlenderLane ??= { running: 0, waiting: [] });

export async function runBlenderProcess(cmd: string, args: string[], timeoutMs: number): Promise<ProcessOutcome> {
  if (lane.running >= MAX_BLENDER_RUNS) {
    logger.info(`[blender] ${lane.running} runs active, waiting behind ${lane.waiting.length} more`);
    // The run that ends hands its place over, so `running` does not change for the one it wakes.
    await new Promise<void>((resolve) => lane.waiting.push(resolve));
  } else {
    lane.running++;
  }
  try {
    return await runLocalProcess(cmd, args, { timeoutMs });
  } finally {
    const next = lane.waiting.shift();
    if (next) next();
    else lane.running--;
  }
}
