/**
 * In-memory background jobs for the walker (modelled on `src/lib/ue-experiment/job-store.ts`).
 *
 * A walk over a 10k-node graph takes seconds, so `POST /api/story/walk` never runs it inside the
 * request: `startWalkJob` registers a job and returns its id at once; the walk then runs in slices
 * of about `WALK_SLICE_MS`, yielding to the event loop (`setImmediate`) between slices so the server
 * stays responsive and `progress` advances. A slice is time, not a number of walks: one walk of a
 * long story costs hundreds of times one walk of a short one. Slicing never changes the result: every walk has its
 * own seeded stream (`walker.ts`).
 *
 * One walk runs at a time, the others wait in order: two at once would only take the same core in turns. A job can be
 * stopped (`stopWalkJob`): a waiting one ends at once, a running one at its next slice. A stopped job has no report,
 * because a sample cut short is not the sample that was asked for.
 *
 * Module-global (survives Next dev HMR), ephemeral (nothing is persisted), and bounded: past
 * `WALK_JOB_CAP` jobs the oldest FINISHED ones are evicted. Timing lives here, never in the walker.
 */

import { randomUUID } from 'node:crypto';
import type { StoryGraph, WalkerOptions, WalkerReport } from '@/lib/story/types';
import { createWalker } from '@/lib/story/walker';
import { logger } from '@/lib/logger';

export type WalkJobState = 'queued' | 'running' | 'done' | 'failed' | 'stopped';

export interface WalkJob {
  id: string;
  state: WalkJobState;
  graphId: string;
  project: string;
  progress: { done: number; total: number };
  report?: WalkerReport;
  error?: string;
  /** Someone asked this running job to end; the walk sees it at its next slice. */
  stopping?: boolean;
  createdAt: number;
  finishedAt?: number;
  /** Wall-clock walk time, measured here (the walker itself has no clock). */
  durationMs?: number;
}

/** Walks per cohort when a request names none (the standard's own example size, §8). */
export const DEFAULT_WALK_SAMPLES = 2000;
/** Upper bound per cohort, so one request cannot pin the server for minutes. */
export const MAX_WALK_SAMPLES = 20000;
/** How long the walk holds the event loop before it yields; a slice ends after the walk in hand. */
export const WALK_SLICE_MS = 25;
/** Jobs kept in memory; past this, the oldest finished jobs are evicted. */
export const WALK_JOB_CAP = 50;

interface Waiting { job: WalkJob; graph: StoryGraph; opts: WalkerOptions }
const g = globalThis as unknown as { pofStoryWalkJobs?: Map<string, WalkJob>; pofStoryWalkLine?: { waiting: Waiting[]; busy: boolean } };
const jobs = g.pofStoryWalkJobs ?? new Map<string, WalkJob>();
if (!g.pofStoryWalkJobs) g.pofStoryWalkJobs = jobs;
const line = (g.pofStoryWalkLine ??= { waiting: [], busy: false });

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function evict(): void {
  if (jobs.size <= WALK_JOB_CAP) return;
  const finished = [...jobs.values()]
    .filter((j) => j.state !== 'queued' && j.state !== 'running')
    .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0));
  for (const j of finished) {
    if (jobs.size <= WALK_JOB_CAP) break;
    jobs.delete(j.id);
  }
}

async function run(job: WalkJob, graph: StoryGraph, opts: WalkerOptions): Promise<void> {
  await tick(); // the request returns before any walking starts
  const t0 = performance.now();
  try {
    job.state = 'running';
    const walker = createWalker(graph, opts);
    job.progress = { done: 0, total: walker.total };
    while (walker.done() < walker.total && !job.stopping) {
      const until = performance.now() + WALK_SLICE_MS;
      do walker.run(1); while (walker.done() < walker.total && performance.now() < until);
      job.progress = { done: walker.done(), total: walker.total };
      await tick();
    }
    if (job.stopping) {
      job.state = 'stopped';
      return;
    }
    job.report = walker.report();
    job.state = 'done';
  } catch (e) {
    job.error = e instanceof Error ? e.message : String(e);
    job.state = 'failed';
    logger.warn(`[story/walk] job ${job.id} failed: ${job.error}`);
  } finally {
    job.durationMs = Math.round((performance.now() - t0) * 100) / 100;
    job.finishedAt = Date.now();
    evict();
  }
}

/** Start the walk that has waited longest, when none is running. */
function runNext(): void {
  if (line.busy) return;
  const next = line.waiting.shift();
  if (!next) return;
  line.busy = true;
  void run(next.job, next.graph, next.opts).finally(() => {
    line.busy = false;
    runNext();
  });
}

/** Register a walk and start it in the background, after the walks already asked for. Returns the job at once (state `queued`). */
export function startWalkJob(graph: StoryGraph, opts: WalkerOptions): WalkJob {
  const job: WalkJob = {
    id: `walk-${randomUUID()}`,
    state: 'queued',
    graphId: graph.graphId,
    project: graph.project,
    progress: { done: 0, total: opts.samples * Math.max(1, opts.cohorts?.length ?? 1) },
    createdAt: Date.now(),
  };
  jobs.set(job.id, job);
  evict();
  line.waiting.push({ job, graph, opts });
  runNext();
  return job;
}

/** End a walk that waits or runs. A finished one is returned as it is; an unknown id is undefined. */
export function stopWalkJob(id: string): WalkJob | undefined {
  const job = jobs.get(id);
  if (!job) return undefined;
  if (job.state === 'queued' && line.waiting.some((w) => w.job === job)) {
    line.waiting = line.waiting.filter((w) => w.job !== job);
    job.state = 'stopped';
    job.finishedAt = Date.now();
  } else if (job.state === 'queued' || job.state === 'running') {
    job.stopping = true;
  }
  return job;
}

export function getWalkJob(id: string): WalkJob | undefined {
  return jobs.get(id);
}

/** Test seam: forget every job. */
export function clearWalkJobs(): void {
  line.waiting = [];
  for (const job of jobs.values()) job.stopping = true;
  jobs.clear();
}
