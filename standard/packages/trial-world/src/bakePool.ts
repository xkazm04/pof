/**
 * A pool of bake workers (`node:worker_threads`). Each worker builds its own world function from the
 * recipe and loads its own ground sets; jobs go to the first idle worker, and the maps come back as
 * transferred buffers, byte-identical to a direct `bakeRegion` call.
 */
import { Worker } from 'node:worker_threads';
import type { BakeJob, TerrainMaps } from './bake.ts';
import type { WorkerInit, WorkerReply } from './bakeWorkerMain.ts';
import type { Recipe } from './recipe.ts';

export interface BakePool {
  bake(job: BakeJob): Promise<TerrainMaps>;
  /** Lets running jobs finish, then stops the workers; afterwards every `bake` rejects. */
  close(): Promise<void>;
}

interface Pending {
  id: number;
  job: BakeJob;
  resolve(m: TerrainMaps): void;
  reject(e: Error): void;
}

const ENTRY = new URL('./bakeWorker.ts', import.meta.url);

export async function createBakePool(recipe: Recipe, source: WorkerInit['source'], workers: number): Promise<BakePool> {
  if (!Number.isInteger(workers) || workers < 1) throw new RangeError(`workers ${workers} must be a positive integer`);
  const init: WorkerInit = { recipe, source };
  const idle: Worker[] = [];
  const busy = new Map<Worker, Pending>();
  const queue: Pending[] = [];
  const all: Worker[] = [];
  let nextId = 1;
  let closed = false;
  let broken: Error | undefined;

  const pump = (): void => {
    while (idle.length > 0 && queue.length > 0) {
      const w = idle.pop()!;
      const p = queue.shift()!;
      busy.set(w, p);
      w.postMessage({ id: p.id, job: p.job });
    }
  };
  const fail = (e: Error): void => {
    broken ??= e;
    for (const p of [...busy.values(), ...queue.splice(0)]) p.reject(e);
    busy.clear();
  };

  const started = Array.from({ length: workers }, () => {
    const w = new Worker(ENTRY, { workerData: init });
    all.push(w);
    return new Promise<void>((resolve, reject) => {
      w.on('message', (m: WorkerReply) => {
        if (m.type === 'ready') {
          idle.push(w);
          resolve();
          pump();
        } else if (m.type === 'failed') {
          reject(new Error(`bake worker failed to start: ${m.error}`));
        } else {
          const p = busy.get(w);
          busy.delete(w);
          idle.push(w);
          if (p && m.type === 'done') p.resolve(m.maps);
          else if (p && m.type === 'error') p.reject(new Error(`the bake of the ${p.job.size} m region at ${p.job.minX}, ${p.job.minZ} failed: ${m.error}`));
          pump();
        }
      });
      w.on('error', (e: Error) => {
        reject(e);
        fail(e);
      });
      w.on('exit', (code) => {
        if (!closed) {
          const e = new Error(`a bake worker exited with code ${code}`);
          reject(e);
          fail(e);
        }
      });
    });
  });
  try {
    await Promise.all(started);
  } catch (e) {
    closed = true;
    await Promise.all(all.map((w) => w.terminate()));
    throw e;
  }

  return {
    bake(job) {
      if (closed) return Promise.reject(new Error('the bake pool is closed'));
      if (broken) return Promise.reject(broken);
      return new Promise<TerrainMaps>((resolve, reject) => {
        queue.push({ id: nextId++, job, resolve, reject });
        pump();
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      // Wait for running and queued jobs, then stop.
      while (busy.size > 0 || queue.length > 0) await new Promise((r) => setTimeout(r, 5));
      await Promise.all(all.map((w) => w.terminate()));
    },
  };
}
