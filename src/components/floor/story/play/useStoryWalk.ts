'use client';

/**
 * Start a walker job for one stored story graph and follow it to the end.
 *
 * `start()` POSTs `/api/story/walk` and the hook then polls `GET /api/story/walk/:jobId` every
 * `UI_TIMEOUTS.storyWalkPoll` until the job is `done` or `failed`. Every async continuation
 * checks a liveness flag first: after unmount there is no further fetch and no setState, and the
 * pending timer is cleared in the effect's cleanup.
 *
 * A poll that never reached the server says nothing about the job, so it is tried again and only
 * {@link MAX_DROPPED_POLLS} in a row end the walk; an answer from the server (the job is gone, or it
 * failed) ends it at once. Failures are reported with the server's own reason (`tryApiFetch` unwraps the envelope's
 * `error`), so a 401/403/404 says why instead of "failed".
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, tryApiFetch } from '@/lib/api-utils';
import { UI_TIMEOUTS } from '@/lib/constants';
import { logger } from '@/lib/logger';
import type { Result } from '@/types/result';
import type { WalkerReport } from '@/lib/story/types';

export interface WalkTarget {
  graphId: string;
  project: string;
}

export interface WalkProgress {
  done: number;
  total: number;
}

/** A finished walk, as the surface keeps it. */
export interface WalkResult {
  jobId: string;
  report: WalkerReport;
  durationMs?: number;
}

export type WalkPhase =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'running'; jobId: string; state: 'queued' | 'running'; progress: WalkProgress }
  | { kind: 'done'; result: WalkResult }
  | { kind: 'stopped' }
  | { kind: 'failed'; message: string };

/** `GET /api/story/walk/:jobId` payload (only what this hook reads). */
interface WalkJobView {
  jobId: string;
  state: 'queued' | 'running' | 'done' | 'failed' | 'stopped';
  progress: WalkProgress;
  report?: WalkerReport;
  error?: string;
  durationMs?: number;
}

/** A job the server accepted and has not finished: what a surface needs to follow it again. */
export interface WalkStart {
  jobId: string;
  state: 'queued' | 'running';
  progress: WalkProgress;
}

/** Polls in a row that may fail to reach the server before the walk is given up. */
const MAX_DROPPED_POLLS = 3;

/** How a surface sends a write: the floor's own sends the page token (`pageWrite`). */
export type WalkWriter = <T>(url: string, method: 'POST' | 'DELETE', body?: string) => Promise<Result<T, string>>;

const plain: WalkWriter = (url, method, body) => tryApiFetch(url, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body }) });

export interface UseStoryWalkOptions {
  write?: WalkWriter;
  seed?: number;
  samples?: number;
  onDone?: (result: WalkResult) => void;
  /** A job already running for this target, followed from the first render. */
  job?: WalkStart | null;
  /** The job to follow, or `null` when it ended. Called even if this surface is gone by then. */
  onJob?: (job: WalkStart | null) => void;
}

export function useStoryWalk(target: WalkTarget | null, opts: UseStoryWalkOptions = {}) {
  const [phase, setPhase] = useState<WalkPhase>(() =>
    opts.job ? { kind: 'running', jobId: opts.job.jobId, state: opts.job.state, progress: opts.job.progress } : { kind: 'idle' },
  );
  /** Why the last Stop did not go through; the walk is then still running. */
  const [stopError, setStopError] = useState('');
  const alive = useRef(true);
  const onDone = useRef(opts.onDone);
  const onJob = useRef(opts.onJob);
  const dropped = useRef(0);

  useEffect(() => {
    onDone.current = opts.onDone;
    onJob.current = opts.onJob;
  }, [opts.onDone, opts.onJob]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const { seed, samples, write = plain } = opts;
  const start = useCallback(async () => {
    if (!target) return;
    dropped.current = 0;
    setStopError('');
    setPhase({ kind: 'starting' });
    const body: Record<string, unknown> = { graphId: target.graphId, project: target.project };
    if (seed !== undefined) body.seed = seed;
    if (samples !== undefined) body.samples = samples;
    const res = await write<WalkStart>('/api/story/walk', 'POST', JSON.stringify(body));
    if (res.ok) onJob.current?.(res.data);
    if (!alive.current) return;
    if (!res.ok) {
      logger.warn(`[story/walk] start failed for ${target.project}/${target.graphId}: ${res.error}`);
      setPhase({ kind: 'failed', message: res.error });
      return;
    }
    setPhase({ kind: 'running', jobId: res.data.jobId, state: res.data.state, progress: res.data.progress });
  }, [target, seed, samples, write]);

  const runningId = phase.kind === 'running' ? phase.jobId : '';
  const stop = useCallback(async () => {
    if (!runningId) return;
    setStopError('');
    const res = await write<{ state: WalkJobView['state'] }>(`/api/story/walk/${encodeURIComponent(runningId)}`, 'DELETE');
    // A walk that finished meanwhile is not stopped: the next poll brings its report.
    if (res.ok && res.data.state !== 'stopped') return;
    if (res.ok) onJob.current?.(null);
    if (!alive.current) return;
    if (res.ok) setPhase({ kind: 'stopped' });
    else setStopError(res.error);
  }, [runningId, write]);

  const reset = useCallback(() => setPhase({ kind: 'idle' }), []);

  // One poll per phase object: every tick sets a NEW running phase, which re-arms the effect.
  useEffect(() => {
    if (phase.kind !== 'running') return;
    let live = true;
    const ac = new AbortController();
    const jobId = phase.jobId;
    const timer = setTimeout(() => {
      void apiFetch<WalkJobView>(`/api/story/walk/${encodeURIComponent(jobId)}`, { signal: ac.signal }).then((job) => {
        if (!live || !alive.current) return;
        dropped.current = 0;
        if (job.state !== 'queued' && job.state !== 'running') onJob.current?.(null);
        if (job.state === 'done' && job.report) {
          const result: WalkResult = { jobId, report: job.report, durationMs: job.durationMs };
          setPhase({ kind: 'done', result });
          onDone.current?.(result);
        } else if (job.state === 'stopped') {
          setPhase({ kind: 'stopped' });
        } else if (job.state === 'failed' || job.state === 'done') {
          setPhase({ kind: 'failed', message: job.error ?? 'the walk finished without a report' });
        } else {
          setPhase({ kind: 'running', jobId, state: job.state, progress: job.progress });
        }
      }, (e: unknown) => {
        if (!live || !alive.current) return;
        // `fetch` rejects with a TypeError only when no answer came back; the job may well be running.
        if (e instanceof TypeError && ++dropped.current < MAX_DROPPED_POLLS) setPhase({ ...phase });
        else {
          onJob.current?.(null);
          setPhase({ kind: 'failed', message: e instanceof Error ? e.message : 'Network error' });
        }
      });
    }, UI_TIMEOUTS.storyWalkPoll);
    return () => {
      live = false;
      clearTimeout(timer);
      ac.abort();
    };
  }, [phase]);

  return { phase, start, stop, stopError, reset };
}
