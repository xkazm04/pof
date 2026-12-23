/**
 * Server-only: slow measuring runs outside the page read. A read asks for a measure and gets what is known now: the
 * value, `cannot` (tried and failed: it is not tried again until the file changes, so an open page never asks in a
 * loop) or `measuring`. A few jobs run at once, one per key however many readers ask. When the last job of a game is
 * finished, `status.changed` is published once and the open page asks again. Not before the page that asked has had
 * time to open its event stream, which replays nothing. Kept in memory only.
 */
import { publishStatusChanged } from '@/lib/game-status/events';
import { logger } from '@/lib/logger';
import { dependOn } from './deps';

export type Measured<T> = { state: 'known'; value: T } | { state: 'cannot' } | { state: 'measuring' };
/** `undefined`: it can not be measured. The signal ends the job's child process. */
export type Measure<T> = (signal: AbortSignal) => Promise<T | undefined>;

const AT_ONCE = 2;
/** A job that has not answered by now can not be measured (each tool has its own shorter limit). */
const LIMIT_MS = 30_000;
const KEPT_MAX = 20_000;
/** The soonest a batch is announced after its first ask. */
const SOONEST_MS = 1500;

interface Job { run: Measure<unknown>; games: Set<string> }

const settled = new Map<string, Measured<unknown>>();
const jobs = new Map<string, Job>();
const queue: string[] = [];
const running = new Set<AbortController>();
/** Jobs each game still waits for, and when its batch was first asked for. */
const owed = new Map<string, { jobs: number; since: number }>();
const announcing = new Set<ReturnType<typeof setTimeout>>();
let idle: (() => void)[] = [];
/** Moves on `stopMeasuring`, so a stopped job that ends late settles nothing. */
let round = 0;

export function measured<T>(key: string, gameId: string, run: Measure<T>): Measured<T> {
  const done = settled.get(key);
  if (done) return done as Measured<T>;
  let job = jobs.get(key);
  if (!job) {
    jobs.set(key, (job = { run, games: new Set() }));
    queue.push(key);
    // After the read that asked: starting a process costs time too.
    setImmediate(pump);
  }
  if (!job.games.has(gameId)) {
    job.games.add(gameId);
    const at = owed.get(gameId);
    if (at) at.jobs++;
    else owed.set(gameId, { jobs: 1, since: Date.now() });
  }
  // An answer built without it is not kept once it is in (`./memo`, `./keep`).
  dependOn(`measure:${key}`, () => (settled.has(key) ? 'in' : `measuring ${round}`));
  return { state: 'measuring' };
}

async function limited(run: Measure<unknown>, stop: AbortController): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => { timer = setTimeout(() => { stop.abort(); resolve(undefined); }, LIMIT_MS); });
  try {
    return await Promise.race([run(stop.signal), late]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

function pump(): void {
  while (running.size < AT_ONCE && queue.length) {
    const key = queue.shift() as string, job = jobs.get(key);
    if (!job) continue;
    const stop = new AbortController(), mine = round;
    running.add(stop);
    void limited(job.run, stop).then((value) => {
      if (mine !== round) return;
      running.delete(stop);
      finish(key, job, value);
      pump();
    });
  }
}

function finish(key: string, job: Job, value: unknown): void {
  if (settled.size >= KEPT_MAX) settled.delete(settled.keys().next().value as string);
  settled.set(key, value === undefined ? { state: 'cannot' } : { state: 'known', value });
  jobs.delete(key);
  for (const gameId of job.games) {
    const at = owed.get(gameId);
    if (!at || --at.jobs > 0) continue;
    owed.delete(gameId);
    announce(gameId, at.since);
  }
  rest();
}

function announce(gameId: string, since: number): void {
  const timer = setTimeout(() => {
    announcing.delete(timer);
    try { publishStatusChanged(gameId, new Date().toISOString()); } catch (e) { logger.warn('[floor] could not announce what was measured', e); }
    rest();
  }, Math.max(0, since + SOONEST_MS - Date.now()));
  announcing.add(timer);
}

const busy = () => jobs.size > 0 || announcing.size > 0;
function rest(): void {
  if (busy()) return;
  for (const done of idle) done();
  idle = [];
}

/** Resolves when nothing is being measured and every batch is announced. */
export const measuringDone = (): Promise<void> => (busy() ? new Promise((resolve) => { idle.push(resolve); }) : Promise.resolve());

/** End every child process and forget what waits; nothing is announced. What was measured stays. */
export function stopMeasuring(): void {
  round++;
  for (const stop of running) stop.abort();
  for (const timer of announcing) clearTimeout(timer);
  announcing.clear();
  running.clear();
  queue.length = 0;
  jobs.clear();
  owed.clear();
  rest();
}
