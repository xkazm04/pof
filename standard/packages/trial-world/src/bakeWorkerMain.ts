/**
 * The bake worker: builds its own world function from the recipe and loads its own ground sets, says
 * `ready`, then bakes one job per message and returns the four maps with their buffers transferred.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { bakeRegion, type BakeJob, type TerrainMaps } from './bake.ts';
import { loadGroundSets, syntheticGroundSets } from './groundSets.ts';
import type { Recipe } from './recipe.ts';
import { createWorldFn } from './worldFn.ts';

export interface WorkerInit {
  recipe: Recipe;
  source: { kitsRoot: string } | { synthetic: true };
}
export type WorkerRequest = { id: number; job: BakeJob };
export type WorkerReply =
  | { type: 'ready' }
  | { type: 'failed'; error: string }
  | { type: 'done'; id: number; maps: TerrainMaps }
  | { type: 'error'; id: number; error: string };

const port = parentPort;
if (!port) throw new Error('bakeWorkerMain runs only on a worker thread');
const init = workerData as WorkerInit;
const say = (m: WorkerReply, transfer: ArrayBuffer[] = []): void => port.postMessage(m, transfer);

try {
  const fn = createWorldFn(init.recipe);
  const sets = 'synthetic' in init.source ? syntheticGroundSets() : await loadGroundSets(init.source.kitsRoot);
  port.on('message', (m: WorkerRequest) => {
    try {
      const maps = bakeRegion(fn, sets, m.job);
      const buffers = [maps.baseColor, maps.normal, maps.orm, maps.light].map((i) => i.rgba.buffer as ArrayBuffer);
      say({ type: 'done', id: m.id, maps }, buffers);
    } catch (e) {
      say({ type: 'error', id: m.id, error: `${(e as Error).name}: ${(e as Error).message}` });
    }
  });
  say({ type: 'ready' });
} catch (e) {
  say({ type: 'failed', error: `${(e as Error).name}: ${(e as Error).message}` });
}
