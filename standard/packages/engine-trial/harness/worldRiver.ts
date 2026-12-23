/**
 * `mode=river` of the world frame (phase 3 Task 10b, Review Focus 5): the river at a streaming border, and before one of
 * its cells is resident. No top-level side effect.
 *
 * Query: a pose (`x`, `y`, `z`, `yaw`, `pitch`, the reference lens); `hold=<sha256>`, the blob of the held cell's water
 * mesh, whose fetch is answered as missing until the mode releases it; `heldCells=<x>,<z>;..` and `heldWater=<id>,..`, every
 * cell whose water surface is that mesh and those surfaces' entity ids (a straight reach repeats one mesh, so holding it
 * holds each such cell); `water=<id>,<id>..`, the
 * entity ids of the cell water surfaces; `waterCells=<x>,<z>;..`, the cells that have a water surface of their own
 * (beyond them the fallback is the only river, so it is judged only there); `fallback=<id>`, the entity of the root
 * layer's whole-river fallback (3 cm below the waterline); `look=<id>` (optional: the runtime is given that look, so
 * the water takes the water path).
 *
 * It settles with the held blob failing (up to a tick cap: the runtime cannot settle while a wanted blob fails) and
 * captures, then releases the blob, settles and captures again at the same pose. From each capture's depth it finds the
 * world cell of every pixel. It answers counts, judged by the test:
 *  - `gap`: pixels the full capture shows as water (a cell surface) that the held capture shows as background: the river
 *    must never show the sky through a missing cell;
 *  - `shoreBed`: pixels the full capture shows as water that the held capture shows as anything else drawn (the bed):
 *    where the bed lies less than the fallback's drop below the waterline, the fallback cannot hide it. Reported;
 *  - `fallbackFull`: fallback pixels of the full capture inside a cell with a water surface, every surface resident: a
 *    second surface;
 *  - `fallbackOutsideHeld`: fallback pixels of the held capture where the full capture shows a resident cell's surface:
 *    a band where the fallback fights a resident surface (judged by the full capture's entity at the same pixel, not by
 *    position: at a grazing view the fallback, 3 cm lower, is met a little farther along the same ray);
 *  - `fallbackInHeld`, `residentWater`: fallback pixels where the full capture shows a held cell's surface, and the
 *    resident cells' water pixels of the held capture, which must both be above 0 for the capture to show the border.
 */
import type { LookId } from '@pof-std/engine-materials';
import type { Capture, FrameRequest } from '@pof-std/engine-render3d';
import { invert, multiply64 } from '@pof-std/engine-render3d';
import { chunkError, type ChunkSource } from '@pof-std/engine-stream';
import { cellAt } from '@pof-std/engine-world';
import type { Run } from './world.ts';
import { postProgress } from './worldClient.ts';
import { settleMeasured } from './worldMeter.ts';
import { WORLD_VIEW, openWorld, policyRecord } from './worldOpen.ts';
import { presentPose } from './worldTimed.ts';

export interface RiverResult {
  heldCells: string[];
  /** Ticks of the held settle (which ends at its cap), and of the settle after the release. */
  heldTicks: number;
  fullTicks: number;
  /** How many times the held blob was asked for while it was held. */
  heldRequests: number;
  gap: number;
  shoreBed: number;
  fallbackFull: number;
  fallbackOutsideHeld: number;
  fallbackInHeld: number;
  residentWater: number;
  /** Water pixels of the full capture. */
  waterFull: number;
  /** The first gap and band pixels, for diagnosis: pixel, held id, full id, world position (x, y, z). */
  examples: string[];
}

/** The held settle's cap: a blob that keeps failing keeps the runtime from settling, so the settle ends here. */
const HELD_TICKS = 3000;

/** The world cell of each pixel the capture drew, from its depth through the frame's inverse projection; undefined for the background. */
function cellsOf(c: Capture, f: FrameRequest, grid: Parameters<typeof cellAt>[0]): ({ x: number; z: number } | undefined)[] {
  const inverse = invert(multiply64(f.projection, f.view));
  if (!inverse) throw new Error('river: the frame has no inverse projection');
  const out: ({ x: number; z: number } | undefined)[] = [];
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const i = y * c.width + x;
      if (c.entityIds[i] === 0) {
        out.push(undefined);
        continue;
      }
      const nx = ((x + 0.5) / c.width) * 2 - 1;
      const ny = 1 - ((y + 0.5) / c.height) * 2;
      const z = c.depth[i];
      const w = inverse[3] * nx + inverse[7] * ny + inverse[11] * z + inverse[15];
      const px = (inverse[0] * nx + inverse[4] * ny + inverse[8] * z + inverse[12]) / w;
      const pz = (inverse[2] * nx + inverse[6] * ny + inverse[10] * z + inverse[14]) / w;
      out.push(cellAt(grid, px, pz));
    }
  }
  return out;
}

export async function river(q: URLSearchParams): Promise<Run> {
  const hold = q.get('hold') ?? '';
  if (!/^[0-9a-f]{64}$/.test(hold)) throw new Error('river: give hold=<sha256> of the held cell\'s water mesh');
  const heldCells = new Set((q.get('heldCells') ?? '').split(';').filter((x) => x !== ''));
  if (heldCells.size === 0) throw new Error('river: give heldCells=<x>,<z>;..');
  const heldWater = new Set((q.get('heldWater') ?? '').split(',').filter((x) => x !== '').map(Number));
  const water = new Set((q.get('water') ?? '').split(',').filter((s) => s !== '').map(Number));
  const fallback = Number(q.get('fallback'));
  const waterCells = new Set((q.get('waterCells') ?? '').split(';').filter((x) => x !== ''));
  if (water.size === 0 || !Number.isInteger(fallback)) throw new Error('river: give water=<ids> and fallback=<id>');
  let holding = true;
  const release = (): void => {
    holding = false;
  };
  let heldRequests = 0;
  const w = await openWorld(q, {
    chunks: (c): ChunkSource => ({
      async get(sha, range, signal) {
        if (sha === hold && holding) {
          // Answered as missing while held: the runtime counts the failure and asks again on a later step.
          heldRequests++;
          throw chunkError('missing', `${sha}: held back by the river case`);
        }
        return c.get(sha, range, signal);
      },
    }),
  });
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  try {
    const { view, pose } = await presentPose(q, w);
    const look = q.get('look');
    if (look !== null) w.runtime.setLighting({ look: look as LookId, shadows: false });
    w.runtime.setCamera(pose);
    postProgress('river: settling with the cell held back', view);
    const a = await settleMeasured(w, () => {}, HELD_TICKS, 'river: held back');
    const heldFrame = w.runtime.frame(WORLD_VIEW, { cull: true });
    const heldCapture = await w.executor.capture(heldFrame);
    release();
    postProgress('river: settling with every cell', view);
    const b = await settleMeasured(w, () => {}, undefined, 'river: released');
    if (!b.settled) throw new Error(`river: did not settle after the release: ${b.detail}`);
    const fullFrame = w.runtime.frame(WORLD_VIEW, { cull: true });
    const full = await w.executor.capture(fullFrame);
    const fullCells = cellsOf(full, fullFrame, w.world.grid);
    const inWaterCell = (c: { x: number; z: number } | undefined): boolean => c !== undefined && waterCells.has(`${c.x},${c.z}`);
    const isWater = (id: number): boolean => water.has(id) || id === fallback;
    const r: RiverResult = {
      heldCells: [...heldCells], heldTicks: a.ticks, fullTicks: b.ticks, heldRequests, gap: 0, shoreBed: 0, fallbackFull: 0, fallbackOutsideHeld: 0,
      fallbackInHeld: 0, residentWater: 0, waterFull: 0, examples: [],
    };
    const inverse = invert(multiply64(heldFrame.projection, heldFrame.view))!;
    const note = (what: string, i: number, f: number, h: number): void => {
      if (r.examples.length >= 12) return;
      const x = i % heldCapture.width;
      const y = (i - x) / heldCapture.width;
      const nx = ((x + 0.5) / heldCapture.width) * 2 - 1;
      const ny = 1 - ((y + 0.5) / heldCapture.height) * 2;
      const z = (h === 0 ? full : heldCapture).depth[i];
      const ww = inverse[3] * nx + inverse[7] * ny + inverse[11] * z + inverse[15];
      const p = [0, 1, 2].map((k) => ((inverse[k] * nx + inverse[4 + k] * ny + inverse[8 + k] * z + inverse[12 + k]) / ww).toFixed(2));
      r.examples.push(`${what} at (${x}, ${y}): held ${h}, full ${f}, world ${p.join(', ')}`);
    };
    for (let i = 0; i < full.entityIds.length; i++) {
      const f = full.entityIds[i];
      const h = heldCapture.entityIds[i];
      if (water.has(f)) r.waterFull++;
      if (f === fallback && inWaterCell(fullCells[i])) r.fallbackFull++;
      if (water.has(f) && h === 0) {
        r.gap++;
        note('gap', i, f, h);
      } else if (water.has(f) && !isWater(h)) {
        r.shoreBed++;
        note('shore bed', i, f, h);
      }
      if (water.has(h)) r.residentWater++;
      if (h === fallback && heldWater.has(f)) r.fallbackInHeld++;
      else if (h === fallback && water.has(f)) {
        r.fallbackOutsideHeld++;
        note('band', i, f, h);
      }
    }
    await w.close();
    return { result: { ...base, status: 'pass', detail: '', river: r } };
  } catch (e) {
    release();
    await w.close();
    throw e;
  }
}
