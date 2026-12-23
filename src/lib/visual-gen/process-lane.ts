/**
 * A line for processes that share something the machine has little of: memory for Blender, the
 * one graphics card for the local generators. At most `max` runs are active; a run past that
 * waits its turn, first come first served, and a run that ends in any way (done, failed, killed,
 * thrown) hands its place to the next one.
 *
 * Module-global by name, like the job stores, so a dev reload does not open a second line.
 */
import { logger } from '@/lib/logger';

interface LaneState { running: number; waiting: (() => void)[] }
const g = globalThis as unknown as { pofProcessLanes?: Map<string, LaneState> };
const lanes = (g.pofProcessLanes ??= new Map<string, LaneState>());

/** Told `true` when a run starts to wait and `false` when its turn comes. Not called for a run that never waits. */
export type OnWaiting = (waiting: boolean) => void;

/** Run `work` in the line called `name`, never more than `max` at once. */
export async function runInLane<T>(name: string, max: number, work: () => Promise<T>, onWaiting?: OnWaiting): Promise<T> {
  let lane = lanes.get(name);
  if (!lane) lanes.set(name, (lane = { running: 0, waiting: [] }));
  const waited = lane.running >= max;
  if (waited) {
    logger.info(`[${name}] ${lane.running} active, waiting behind ${lane.waiting.length} more`);
    onWaiting?.(true);
    // The run that ends hands its place over, so `running` does not change for the one it wakes.
    await new Promise<void>((resolve) => lane.waiting.push(resolve));
  } else {
    lane.running++;
  }
  try {
    if (waited) onWaiting?.(false); // inside the try: whatever fails from here on gives the place back
    return await work();
  } finally {
    const next = lane.waiting.shift();
    if (next) next();
    else lane.running--;
  }
}
