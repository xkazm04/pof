/**
 * Does a GPU executor's capture agree with the CPU reference's capture of the same frame? Entity ids decide what is
 * where; depth decides whether it is at the right distance. The rules (Task 11, rulings 7, R24 and R25) tolerate what
 * two correct rasterisers may differ on, a pixel along a silhouette, and nothing else:
 *
 *  - `idDiff`: the fraction of pixels whose id differs.
 *  - `interiorDiff`: the fraction of all pixels that differ and are interior, a pixel being interior when every
 *    reference pixel within Chebyshev distance 2 has its reference id. A wrong id away from every edge is never a
 *    rasterisation difference, so the starting threshold allows none.
 *  - `missingEntities` / `extraEntities`: ids (never 0) with at least `missingEntityMinPixels` pixels in one capture
 *    and none in the other.
 *  - `shrunkEntities` (ruling R26): ids with at least `shrunkEntityMinPixels` reference pixels of which the capture,
 *    counting the id anywhere, keeps fewer than `shrunkEntityKeep` of that count. A thin entity (a pole, a fence) that
 *    loses most of its pixels changes too few pixels to fail `idDiff` and none of them is interior, so without this
 *    rule it would pass. An entity with no pixel left is `missing`, not also shrunk.
 *  - `terrainLost`: pixels where the capture is background, the reference is terrain and no reference pixel within
 *    Chebyshev distance 2 is background. Terrain turned to sky anywhere but along the reference's own sky silhouette
 *    is a crack or missing ground, enclosed or not; it must be 0.
 *  - depth, over pixels whose ids match and are not background: `depthOver` is the fraction whose linear depth is off
 *    by more than `max(depthAbsMetres, depthRel * d)` from the reference's `d`; it passes at most `1 - depthQuantile`.
 *  - `terrainHoles`: pixels of enclosed background (not 4-connected through background to the top row) whose whole
 *    border is terrain. A heightfield seen from a camera without roll cannot enclose sky, so such a component is a
 *    crack between terrain levels or ground cut away; the capture may have none. `holes`, every enclosed background
 *    pixel, is reported as information only: sky through an opening of a building or a sliver between a rock and the
 *    ground is enclosed too, and a missing building is caught by the entity and interior rules (ruling R24).
 *  - `largestRegion`, the largest 8-connected set of differing pixels, is reported only: a one-pixel shift along a
 *    long edge is a large region and correct. Above `largestRegionReport` `notes` carries a line that does not fail
 *    the comparison.
 *
 * `pass` needs every condition; `why` names each failed condition with its numbers and holds nothing else, so
 * `why.length === 0` is the same as `pass`. Information that is not a condition goes to `notes` (R26). The comparison refuses (throws)
 * captures of different sizes or of no pixels, and a reference that draws something while `terrainIds` is empty, so a
 * missing terrain list cannot switch the terrain rules off. Pure, no I/O.
 */
import type { Capture } from '@pof-std/engine-render3d';

export interface Thresholds { idDiffMax: number; interiorDiffMax: number; largestRegionReport: number; missingEntityMinPixels: number; shrunkEntityMinPixels: number; shrunkEntityKeep: number; depthAbsMetres: number; depthRel: number; depthQuantile: number; frozen: boolean }

export interface Comparison {
  pixels: number;
  idDiff: number;
  interiorDiff: number;
  /** Reported only; see `largestRegionReport`. */
  largestRegion: number;
  missingEntities: number[];
  extraEntities: number[];
  /** Entities with at least `shrunkEntityMinPixels` reference pixels that kept fewer than `shrunkEntityKeep` of them (R26). */
  shrunkEntities: number[];
  depthOver: number;
  /** Enclosed background of the compared capture and of the reference: information, not a pass condition. */
  holes: number;
  referenceHoles: number;
  /** Enclosed background bordered only by terrain, in the compared capture: must be 0 (with `partialCook`, what the reference does not share). */
  terrainHoles: number;
  /** With `partialCook` only: terrain-hole pixels of the capture that the reference shows as background too. */
  sharedTerrainHoles?: number;
  /** Terrain in the reference, background in the capture, away from the reference's sky silhouette: must be 0. */
  terrainLost: number;
  pass: boolean;
  /** The failed conditions only: empty exactly when `pass`. */
  why: string[];
  /** Reported, never a condition (today: `largestRegion` above `largestRegionReport`). */
  notes: string[];
}

type Ids = Pick<Capture, 'width' | 'height' | 'entityIds'>;
type IdsDepth = Pick<Capture, 'width' | 'height' | 'entityIds' | 'depth'>;

/** Metres along the view axis for a depth-buffer value z (0 at near, 1 at far) of the shared perspective projection. */
export function linearDepth(z: number, near: number, far: number): number {
  return (near * far) / (far - z * (far - near));
}

/** Background pixels (id 0) not connected through background (4-connected) to the top row. */
export function holes(c: Ids): number {
  const mask = holeMask(c);
  let n = 0;
  for (const b of mask) n += b;
  return n;
}

/**
 * The first pixel (row-major) of each terrain-hole component, with its size; see `terrainHoles`. With `into`, every
 * pixel of every terrain-hole component is also set to 1 there.
 */
export function terrainHoleComponents(c: Ids, terrainIds: ReadonlySet<number>, into?: Uint8Array): { x: number; y: number; pixels: number }[] {
  const { width: w, height: h, entityIds: ids } = c;
  const mask = holeMask(c);
  const done = new Uint8Array(w * h);
  const out: { x: number; y: number; pixels: number }[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (mask[s] === 0 || done[s] === 1) continue;
    done[s] = 1;
    stack.push(s);
    let pixels = 0;
    let border = 0;
    let terrainOnly = true;
    const members: number[] = [];
    while (stack.length > 0) {
      const i = stack.pop()!;
      pixels++;
      if (into) members.push(i);
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w || (dx === 0 && dy === 0)) continue;
          const j = yy * w + xx;
          const id = ids[j];
          if (id !== 0) {
            border++;
            if (!terrainIds.has(id)) terrainOnly = false;
          } else if (mask[j] === 1 && done[j] === 0 && (dx === 0 || dy === 0)) {
            done[j] = 1;
            stack.push(j);
          }
        }
      }
    }
    if (terrainOnly && border > 0) {
      out.push({ x: s % w, y: Math.floor(s / w), pixels });
      if (into) for (const i of members) into[i] = 1;
    }
  }
  return out;
}

/**
 * Pixels of the 4-connected components of enclosed background whose 8-neighbourhood border is not empty and holds
 * only ids in `terrainIds`: cracks between terrain levels and ground cut away.
 */
export function terrainHoles(c: Ids, terrainIds: ReadonlySet<number>): number {
  return terrainHoleComponents(c, terrainIds).reduce((a, k) => a + k.pixels, 0);
}

/** 1 where a background pixel is not 4-connected through background to the top row. */
function holeMask(c: Ids): Uint8Array {
  const { width: w, height: h, entityIds: ids } = c;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) {
    if (ids[x] === 0) {
      seen[x] = 1;
      stack.push(x);
    }
  }
  while (stack.length > 0) {
    const i = stack.pop()!;
    const x = i % w;
    const visit = (j: number): void => {
      if (seen[j] === 0 && ids[j] === 0) {
        seen[j] = 1;
        stack.push(j);
      }
    };
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i + w < w * h) visit(i + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (ids[i] === 0 && seen[i] === 0) out[i] = 1;
  return out;
}

/** The largest 8-connected component of set pixels in `mask`. */
function largestComponent(mask: Uint8Array, w: number, h: number): number {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  let best = 0;
  for (let s = 0; s < w * h; s++) {
    if (mask[s] === 0 || seen[s] === 1) continue;
    seen[s] = 1;
    stack.push(s);
    let size = 0;
    while (stack.length > 0) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w || (dx === 0 && dy === 0)) continue;
          const j = yy * w + xx;
          if (mask[j] === 1 && seen[j] === 0) {
            seen[j] = 1;
            stack.push(j);
          }
        }
      }
    }
    if (size > best) best = size;
  }
  return best;
}

/** How many pixels of a capture are interior: every pixel within Chebyshev distance 2 has its id. */
export function interiorPixels(c: Ids): number {
  let n = 0;
  for (const b of interiorMask(c)) n += b;
  return n;
}

/** True where no pixel within Chebyshev distance 2 is background. */
function awayFromBackground(c: Ids): Uint8Array {
  const { width: w, height: h, entityIds: ids } = c;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let away = 1;
      for (let dy = -2; dy <= 2 && away; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < w && ids[yy * w + xx] === 0) {
            away = 0;
            break;
          }
        }
      }
      out[y * w + x] = away;
    }
  }
  return out;
}

/** True where every reference pixel within Chebyshev distance 2 has the pixel's own reference id. */
function interiorMask(c: Ids): Uint8Array {
  const { width: w, height: h, entityIds: ids } = c;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const id = ids[y * w + x];
      let interior = 1;
      for (let dy = -2; dy <= 2 && interior; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          if (ids[yy * w + xx] !== id) {
            interior = 0;
            break;
          }
        }
      }
      out[y * w + x] = interior;
    }
  }
  return out;
}

function pixelCounts(ids: Uint32Array): Map<number, number> {
  const m = new Map<number, number>();
  for (const id of ids) if (id !== 0) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
}

const pct = (f: number): string => `${(f * 100).toFixed(4)} %`;

/** Compares `got` with `reference` (same size, or it throws); `terrainIds` are the reference entry's terrain entities. */
/**
 * `o.partialCook`: the world is a partial cook (a pilot), where terrain the catalog does not hold leaves background
 * inside the view in the reference too. A terrain-hole pixel of the capture that is background in the reference as well
 * is then the cook's, not a crack: it is counted in `sharedTerrainHoles` and a note, and only the rest fail. Without it
 * the rule is phase 2's: every terrain-hole pixel fails (a complete cook's references have none).
 */
export function compareCapture(
  reference: IdsDepth, got: IdsDepth, camera: { near: number; far: number }, t: Thresholds, terrainIds: ReadonlySet<number>, o: { partialCook?: boolean } = {},
): Comparison {
  if (reference.width !== got.width || reference.height !== got.height) {
    throw new RangeError(`compareCapture: size ${got.width}x${got.height} differs from the reference's ${reference.width}x${reference.height}`);
  }
  const { width: w, height: h } = reference;
  const n = w * h;
  if (n === 0) throw new RangeError('compareCapture: the captures have no pixels');
  const ref = reference.entityIds;
  const ids = got.entityIds;
  if (terrainIds.size === 0 && ref.some((id) => id !== 0)) {
    throw new RangeError('compareCapture: the reference draws something but terrainIds is empty, which would switch the terrain rules off');
  }
  const interior = interiorMask(reference);
  const away = awayFromBackground(reference);
  let terrainLost = 0;
  const diff = new Uint8Array(n);
  let differing = 0;
  let interiorDiffering = 0;
  let compared = 0;
  let over = 0;
  for (let i = 0; i < n; i++) {
    if (ref[i] !== ids[i]) {
      diff[i] = 1;
      differing++;
      if (interior[i] === 1) interiorDiffering++;
      if (ids[i] === 0 && away[i] === 1 && terrainIds.has(ref[i])) terrainLost++;
    } else if (ref[i] !== 0) {
      compared++;
      const d = linearDepth(reference.depth[i], camera.near, camera.far);
      const g = linearDepth(got.depth[i], camera.near, camera.far);
      if (!(Math.abs(g - d) <= Math.max(t.depthAbsMetres, t.depthRel * d))) over++;
    }
  }
  const refCounts = pixelCounts(ref);
  const gotCounts = pixelCounts(ids);
  const missingEntities = [...refCounts].filter(([id, c]) => c >= t.missingEntityMinPixels && !gotCounts.has(id)).map(([id]) => id).sort((a, b) => a - b);
  const extraEntities = [...gotCounts].filter(([id, c]) => c >= t.missingEntityMinPixels && !refCounts.has(id)).map(([id]) => id).sort((a, b) => a - b);
  const shrunkEntities = [...refCounts]
    .filter(([id, c]) => c >= t.shrunkEntityMinPixels && gotCounts.has(id) && gotCounts.get(id)! < c * t.shrunkEntityKeep)
    .map(([id]) => id).sort((a, b) => a - b);
  const idDiff = differing / n;
  const interiorDiff = interiorDiffering / n;
  const largestRegion = largestComponent(diff, w, h);
  const depthOver = compared === 0 ? 0 : over / compared;
  const gotHoles = holes(got);
  const referenceHoles = holes(reference);
  const holeAt = new Uint8Array(n);
  const terrain = terrainHoleComponents(got, terrainIds, holeAt);
  let shared = 0;
  if (o.partialCook) for (let i = 0; i < n; i++) if (holeAt[i] === 1 && ref[i] === 0) shared++;
  const gotTerrainHoles = terrain.reduce((a, k) => a + k.pixels, 0) - shared;

  const why: string[] = [];
  if (idDiff > t.idDiffMax) why.push(`idDiff ${pct(idDiff)} (${differing} pixels) is above ${pct(t.idDiffMax)}`);
  if (interiorDiff > t.interiorDiffMax) why.push(`interiorDiff ${pct(interiorDiff)} (${interiorDiffering} pixels) is above ${pct(t.interiorDiffMax)}`);
  if (missingEntities.length > 0) why.push(`missing entities ${missingEntities.join(', ')} (at least ${t.missingEntityMinPixels} reference pixels, none in the capture)`);
  if (extraEntities.length > 0) why.push(`extra entities ${extraEntities.join(', ')} (at least ${t.missingEntityMinPixels} pixels, none in the reference)`);
  if (shrunkEntities.length > 0) {
    const kept = shrunkEntities.slice(0, 5).map((id) => `${id} (${gotCounts.get(id)} of ${refCounts.get(id)})`).join(', ');
    why.push(`shrunk entities ${shrunkEntities.join(', ')}: fewer than ${t.shrunkEntityKeep * 100} % of their reference pixels (at least ${t.shrunkEntityMinPixels}) kept: ${kept}`);
  }
  if (depthOver > 1 - t.depthQuantile) why.push(`depth off on ${pct(depthOver)} of ${compared} matching pixels (${over}), above ${pct(1 - t.depthQuantile)}`);
  if (terrainLost > 0) why.push(`terrainLost ${terrainLost} pixels: terrain in the reference is background in the capture away from the reference's sky silhouette`);
  if (gotTerrainHoles > 0) why.push(`terrainHoles ${gotTerrainHoles} pixels in ${terrain.length} components bordered only by terrain, the first at (${terrain[0].x}, ${terrain[0].y})`);
  const pass = why.length === 0;
  const notes: string[] = [];
  if (largestRegion > t.largestRegionReport) notes.push(`largestRegion ${largestRegion} pixels is above ${t.largestRegionReport} (reported, not a condition)`);
  if (shared > 0) notes.push(`sharedTerrainHoles ${shared} pixels: enclosed background bordered by terrain that the reference shows as background too (a partial cook's, not a condition)`);
  return {
    pixels: n, idDiff, interiorDiff, largestRegion, missingEntities, extraEntities, shrunkEntities, depthOver, holes: gotHoles, referenceHoles, terrainHoles: gotTerrainHoles, terrainLost, pass, why, notes,
    ...(o.partialCook ? { sharedTerrainHoles: shared } : {}),
  };
}
