/**
 * How many finished jobs an in-memory job store keeps for status polls. Without a cap a store
 * holds every job, with its result, for the life of the server.
 */
export const MAX_RETAINED_JOBS = 200;

/** Drop the oldest SETTLED jobs until the store is back inside the cap. A running job is never dropped. */
export function evictSettledJobs(jobs: Map<string, { status: string }>): void {
  for (const [id, j] of jobs) {
    if (jobs.size <= MAX_RETAINED_JOBS) break;
    if (j.status !== 'running') jobs.delete(id);
  }
}
