/**
 * In-memory job store for experiment runs. A run launches a UE editor (minutes),
 * so the API is job-based: POST /run starts a job + returns an id; GET /status/:id
 * polls it. Module-global (survives Next dev HMR) — mirrors cli-service's
 * `activeExecutions`. Jobs are ephemeral; no persistence needed.
 */
import { runExperiment, type ExperimentSpec, type ExperimentResult, type RunnerDeps } from './runner';
import { saveExperimentRun } from './experiment-db';
import { logger } from '@/lib/logger';

export interface ExperimentJob {
  id: string;
  status: 'running' | 'done' | 'error';
  spec: ExperimentSpec;
  result?: ExperimentResult;
  error?: string;
  startedAt: number;
}

const g = globalThis as unknown as { pofExperimentJobs?: Map<string, ExperimentJob> };
const jobs = g.pofExperimentJobs ?? new Map<string, ExperimentJob>();
if (!g.pofExperimentJobs) g.pofExperimentJobs = jobs;

type Runner = (spec: ExperimentSpec, deps?: RunnerDeps) => Promise<ExperimentResult>;
type Persist = (job: ExperimentJob) => void;

/** Persist a finished run to the durable history (best-effort). */
function defaultPersist(job: ExperimentJob): void {
  if (!job.result) return;
  try {
    saveExperimentRun({ id: job.id, createdAt: new Date(job.startedAt).toISOString(), spec: job.spec, result: job.result });
  } catch (e) {
    // History is best-effort and never fails a run, but a run missing from it must leave a trace.
    logger.warn(`[ue-experiment] run ${job.id} finished but was not saved to the history: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Start an experiment job (fire-and-forget). Returns the job id immediately.
 * `runner`/`persist` are injectable for tests; default to the real ones. */
export function startExperimentJob(spec: ExperimentSpec, deps?: RunnerDeps, runner: Runner = runExperiment, persist: Persist = defaultPersist): string {
  const id = `exp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const job: ExperimentJob = { id, status: 'running', spec, startedAt: Date.now() };
  jobs.set(id, job);
  // The job id IS the run's identity in `visual_verifications` (moduleId 'experiment'), so a
  // verdict recorded there can be traced back to the run that produced it.
  runner(spec, { ...deps, runId: deps?.runId ?? id })
    .then((result) => { job.result = result; job.status = 'done'; persist(job); })
    .catch((e: unknown) => { job.error = e instanceof Error ? e.message : String(e); job.status = 'error'; });
  return id;
}

export function getExperimentJob(id: string): ExperimentJob | undefined {
  return jobs.get(id);
}
