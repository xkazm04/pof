/**
 * The shadow planner (phase 3 plan P14, Task 9 ruling 6): the frame's one shadow map, decided in the runtime and sent
 * in the locked frame, so every executor draws the same projection from the same casters. Pure: a camera, the sun and
 * the resident rows in, the shadow block out; identical inputs give an identical block.
 *
 * The map. Orthographic along the sun, `mapSize` texels over `extent` metres (1024 over 40 m: 0.039 m a texel). In the
 * light's frame a point p has x = p . lx, y = p . ly (two unit vectors across the sun) and s = p . sun, its height toward
 * the sun. The map is centred on the ground a quarter of the extent ahead of the camera (its horizontal forward, at the
 * ground height under the camera), and that centre is SNAPPED to whole texels in the light's x and y: the projection
 * only ever moves by whole texels, so a static scene's shadow edges stay on the same texel boundaries as the camera
 * moves. The extent is constant.
 *
 * Casters. Every resident row whose box meets the map's volume: the map's square swept along the sun without end, so a
 * caster outside the map's ground footprint toward the sun whose shadow falls into the map is in it, and one behind is
 * not. The camera's frustum plays no part. A row that does not cast (water) is never listed; each caster names its own
 * LOD and part (terrain its surface part, so a skirt never casts). The list is in canonical order, then by handle.
 *
 * Depth. The near plane lies above the highest caster toward the sun and the far plane below the lowest caster or resident
 * terrain in the volume (water lies on terrain, and the root's river fallback runs under the whole world, hidden by the
 * ground wherever there is no river), each padded by `SHADOW_DEPTH_PAD` and quantised outward to
 * `SHADOW_DEPTH_QUANTUM`, so the planes do not change every frame and nothing that should cast or be shadowed lies
 * outside depth 0..1 (`shadowReceive` lights a receiver outside it). A box's part outside the volume does not move the
 * planes: a box is cut to the volume's horizontal bounds over its own heights, and its depth range to the depths the
 * volume spans over those heights.
 */
import type { FrameShadow } from '@pof-std/engine-render3d';
import type { CameraPose } from './planner.ts';

/** What a caller may change about the shadow map; every value has a default (`DEFAULT_SHADOW_OPTIONS`). */
export interface ShadowOptions {
  /** Texels per side of the square map. */
  mapSize: number;
  /** Metres of world the map spans per side; `extent / mapSize` is the frame's `texelWorld`. */
  extent: number;
  /** Metres; see `FrameShadow.depthBias`. */
  depthBias: number;
  /** Metres; see `FrameShadow.normalBias`. */
  normalBias: number;
  /** See `FrameShadow.fadeStart`. */
  fadeStart: number;
  /** The ground height the map is centred at; omitted: the height of the resident terrain under the camera. */
  groundHeight?: number;
}

/** The default map's texel: 40 m over 1024 texels, 0.039 m. */
const DEFAULT_TEXEL = 40 / 1024;

/**
 * 1024 texels over 40 m: 0.039 m a texel (ledger R48: 64 m, 0.0625 m a texel, left shadow edges near the camera in
 * blocks). The biases are stated in texels, `depthBias` 0.25 of one (0.0098 m) and `normalBias` 1.45 (0.0566 m), and
 * keep a flat lit receiver free of acne under the 3 by 3 filter: across the filter a neighbour texel's stored depth can
 * lie up to 1.5 texels times tan(angle to the sun) nearer the light than the receiver (0.059 m with the baked sun on
 * flat ground, where tan is about 1); the receiver's margin is `depthBias + normalBias / cos(angle)`,
 * 0.0098 + 0.0566 / 0.70 = 0.091 m there, and it grows as the surface turns from the sun as fast as the need does
 * (`shadowPlanner.test.ts` checks flat ground at three sun heights, 10,000 receivers each). The smaller biases detach a
 * figure's shadow from its feet less (about 7 cm on flat ground, against 19 cm before). The map is centred a quarter of
 * its extent ahead of the camera, so the hand-over to the baked shadows now begins 10 to 15 m away.
 */
export const DEFAULT_SHADOW_OPTIONS: Readonly<Omit<ShadowOptions, 'groundHeight'>> = Object.freeze({
  mapSize: 1024, extent: 40, depthBias: 0.25 * DEFAULT_TEXEL, normalBias: 1.45 * DEFAULT_TEXEL, fadeStart: 0.75,
});

/** The largest `mapSize` a caller may set: the largest texture side the trial's executors are asked for. */
export const SHADOW_MAP_SIZE_MAX = 16384;

/**
 * Checks shadow options a caller set, as the runtime takes them: `mapSize` an integer in 1..`SHADOW_MAP_SIZE_MAX`,
 * `extent` finite and above 0, both biases finite and at least 0, `fadeStart` finite in 0 (inclusive) to 1 (exclusive),
 * and `groundHeight`, when given, finite. Throws a RangeError naming the first option that is not; the frame rules would
 * refuse every frame planned from it, later and far from where it was set.
 */
export function checkShadowOptions(o: ShadowOptions): ShadowOptions {
  const fails = (name: string, rule: string, v: unknown): never => {
    throw new RangeError(`shadow ${name} must be ${rule}, not ${String(v)}`);
  };
  if (!(Number.isInteger(o.mapSize) && o.mapSize >= 1 && o.mapSize <= SHADOW_MAP_SIZE_MAX)) fails('mapSize', `an integer in 1..${SHADOW_MAP_SIZE_MAX}`, o.mapSize);
  if (!(Number.isFinite(o.extent) && o.extent > 0)) fails('extent', 'a finite number above 0', o.extent);
  if (!(Number.isFinite(o.depthBias) && o.depthBias >= 0)) fails('depthBias', 'a finite number of at least 0', o.depthBias);
  if (!(Number.isFinite(o.normalBias) && o.normalBias >= 0)) fails('normalBias', 'a finite number of at least 0', o.normalBias);
  if (!(Number.isFinite(o.fadeStart) && o.fadeStart >= 0 && o.fadeStart < 1)) fails('fadeStart', 'a finite number in 0 (inclusive) to 1 (exclusive)', o.fadeStart);
  if (o.groundHeight !== undefined && !Number.isFinite(o.groundHeight)) fails('groundHeight', 'a finite number', o.groundHeight);
  return o;
}

/** Metres the near and far planes keep beyond the highest caster and the lowest caster or terrain, before they are quantised. */
export const SHADOW_DEPTH_PAD = 1;
/** Metres: the near and far planes are multiples of this, rounded outward. */
export const SHADOW_DEPTH_QUANTUM = 4;

/** One resident row as the planner sees it. */
export interface ShadowResident {
  handle: number;
  /** The row's canonical order (the binder's): the caster list is sorted by it, then by handle. */
  order: readonly number[];
  /** A terrain row: it also tells the ground height under the camera. */
  terrain: boolean;
  /** World-space bounds of what the row draws (a terrain row: its surface). */
  min: readonly number[];
  max: readonly number[];
  /** False for a row that never casts (water). */
  casts: boolean;
  /** What the shadow pass draws for it: a LOD, and a part index or `ROW_PART`. */
  lod: number;
  part: number;
}

export interface ShadowPlan {
  /** The frame's shadow block. */
  shadow: FrameShadow;
  /** The light's near and far planes, in metres along the sun (s = p . sun): depth 0 at `near`, 1 at `far`. */
  near: number;
  far: number;
  /** The snapped centre of the map, a world point at the ground height. */
  centre: [number, number, number];
  /** The ground height the map was centred at. */
  ground: number;
}

type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const compareOrder = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
};

/** The world box of a local box under a column-major transform (a rotation, a uniform scale and a move). */
export function transformedBounds(min: readonly number[], max: readonly number[], m: ArrayLike<number>): { min: V3; max: V3 } {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 8; k++) {
    const p = [k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]];
    for (let a = 0; a < 3; a++) {
      const v = m[a] * p[0] + m[4 + a] * p[1] + m[8 + a] * p[2] + m[12 + a];
      lo[a] = Math.min(lo[a], v);
      hi[a] = Math.max(hi[a], v);
    }
  }
  return { min: lo, max: hi };
}

/**
 * The height range of each part of a `terrain` layout mesh's LOD: the lowest and highest y (bytes 4..7 of each 20-byte
 * vertex, float32) of the vertices that part's indices name. The runtime keeps it for every terrain mesh it uploads, so a
 * terrain row's caster bounds are its own heights and not the world's height range.
 */
export function terrainPartHeights(vertices: Uint8Array, lod: { indices: ArrayLike<number>; parts: ArrayLike<number> }): [number, number][] {
  const view = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength);
  const out: [number, number][] = [];
  for (let p = 0; p + 1 < lod.parts.length; p += 2) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = lod.parts[p]; i < lod.parts[p] + lod.parts[p + 1]; i++) {
      const y = view.getFloat32(lod.indices[i] * 20 + 4, true);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    out.push(lo <= hi ? [lo, hi] : [0, 0]);
  }
  return out;
}

/** Two unit vectors across the sun, and the sun itself made a unit vector: the light's x, y and depth axes. */
function lightAxes(sun: readonly number[]): { lx: V3; ly: V3; d: V3 } {
  const l = Math.hypot(sun[0], sun[1], sun[2]);
  const d: V3 = l > 0 ? [sun[0] / l, sun[1] / l, sun[2] / l] : [0, 1, 0];
  // lx is level (no y), across the sun's horizontal direction; straight overhead, world +x.
  const h = Math.hypot(d[0], d[2]);
  const lx: V3 = h > 1e-6 ? [d[2] / h, 0, -d[0] / h] : [1, 0, 0];
  const ly: V3 = [d[1] * lx[2] - d[2] * lx[1], d[2] * lx[0] - d[0] * lx[2], d[0] * lx[1] - d[1] * lx[0]];
  return { lx, ly, d };
}

/** The ground height under the camera: the middle of the smallest resident terrain box whose footprint holds it. */
function groundUnder(c: CameraPose, residents: readonly ShadowResident[]): number {
  let best: ShadowResident | undefined;
  let area = Infinity;
  for (const r of residents) {
    if (!r.terrain || !(c.x >= r.min[0] && c.x < r.max[0] && c.z >= r.min[2] && c.z < r.max[2])) continue;
    const a = (r.max[0] - r.min[0]) * (r.max[2] - r.min[2]);
    if (a < area || (a === area && best !== undefined && compareOrder(r.order, best.order) < 0)) {
      best = r;
      area = a;
    }
  }
  return best ? (best.min[1] + best.max[1]) / 2 : c.y;
}

/**
 * The frame's shadow block for a camera, the sun (toward it) and the resident rows; see the file's comment for the
 * rules. `options` default to `DEFAULT_SHADOW_OPTIONS`.
 */
export function planShadow(camera: CameraPose, sun: readonly number[], residents: readonly ShadowResident[], options: Partial<ShadowOptions> = {}): ShadowPlan {
  const o = { ...DEFAULT_SHADOW_OPTIONS, ...options };
  const texel = o.extent / o.mapSize;
  const half = o.extent / 2;
  const { lx, ly, d } = lightAxes(sun);
  const ground = o.groundHeight ?? groundUnder(camera, residents);
  const ahead = o.extent / 4;
  const point: V3 = [camera.x + Math.sin(camera.yaw) * ahead, ground, camera.z + Math.cos(camera.yaw) * ahead];
  const cx = Math.round(dot(point, lx) / texel) * texel;
  const cy = Math.round(dot(point, ly) / texel) * texel;
  // The snapped centre on the ground: the point with light x and y (cx, cy) at the ground height. It moves only when the
  // snap or the ground does. With the sun at the horizon no such point is near; the unsnapped depth stands in.
  const sc = d[1] > 1e-6 ? (ground - cx * lx[1] - cy * ly[1]) / d[1] : dot(point, d);
  const centre: V3 = [cx * lx[0] + cy * ly[0] + sc * d[0], cx * lx[1] + cy * ly[1] + sc * d[1], cx * lx[2] + cy * ly[2] + sc * d[2]];

  // The volume's horizontal bounds at a height: the map's four corners carried along the sun to that height. With the
  // sun near the horizon that carry has no useful bound, and a box is judged by its light-space bounds alone.
  const steep = d[1] >= 0.05;
  const footprint = (y: number): [number, number, number, number] => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [a, b] of [[cx - half, cy - half], [cx + half, cy - half], [cx - half, cy + half], [cx + half, cy + half]]) {
      const s = (y - a * lx[1] - b * ly[1]) / d[1];
      const x = a * lx[0] + b * ly[0] + s * d[0];
      const z = a * lx[2] + b * ly[2] + s * d[2];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    return [x0, x1, z0, z1];
  };

  interface Inside { r: ShadowResident; sMin: number; sMax: number }
  const inside: Inside[] = [];
  for (const r of residents) {
    let min = [r.min[0], r.min[1], r.min[2]];
    let max = [r.max[0], r.max[1], r.max[2]];
    if (steep) {
      const a = footprint(min[1]);
      const b = footprint(max[1]);
      min = [Math.max(min[0], Math.min(a[0], b[0])), min[1], Math.max(min[2], Math.min(a[2], b[2]))];
      max = [Math.min(max[0], Math.max(a[1], b[1])), max[1], Math.min(max[2], Math.max(a[3], b[3]))];
      if (min[0] > max[0] || min[2] > max[2]) continue;
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, s0 = Infinity, s1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const p = [k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]];
      const x = dot(p, lx), y = dot(p, ly), s = dot(p, d);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); s0 = Math.min(s0, s); s1 = Math.max(s1, s);
    }
    if (x1 < cx - half || x0 > cx + half || y1 < cy - half || y0 > cy + half) continue;
    if (steep) {
      // The volume between the box's own heights spans only so much along the sun: s = (y - x lx.y - y' ly.y) / sun.y over
      // the map's square and those heights. A flat receiver across the map spans 64 m x |ly.y| / sun.y of depth and no more.
      let p0 = Infinity, p1 = -Infinity;
      for (const y of [min[1], max[1]]) {
        for (const a of [cx - half, cx + half]) {
          for (const b of [cy - half, cy + half]) {
            const v = (y - a * lx[1] - b * ly[1]) / d[1];
            p0 = Math.min(p0, v); p1 = Math.max(p1, v);
          }
        }
      }
      s0 = Math.max(s0, p0);
      s1 = Math.min(s1, p1);
      if (s0 > s1) continue;
    }
    inside.push({ r, sMin: s0, sMax: s1 });
  }

  const casters = inside.filter((i) => i.r.casts).sort((a, b) => compareOrder(a.r.order, b.r.order) || a.r.handle - b.r.handle);
  // Toward the sun: above every caster; away: below every caster and every piece of terrain. Nothing there: around the centre.
  const below = inside.filter((i) => i.r.casts || i.r.terrain);
  const top = casters.length > 0 ? Math.max(...casters.map((i) => i.sMax)) : sc;
  const bottom = below.length > 0 ? Math.min(...below.map((i) => i.sMin)) : sc;
  const near = Math.ceil((top + SHADOW_DEPTH_PAD) / SHADOW_DEPTH_QUANTUM) * SHADOW_DEPTH_QUANTUM + 0;
  const far = Math.floor((bottom - SHADOW_DEPTH_PAD) / SHADOW_DEPTH_QUANTUM) * SHADOW_DEPTH_QUANTUM + 0;
  const range = near - far;

  // World to shadow clip, column-major: x = (p.lx - cx) / half, y = (p.ly - cy) / half, depth = (near - p.sun) / range.
  const m = new Float32Array(16);
  m[0] = lx[0] / half; m[4] = lx[1] / half; m[8] = lx[2] / half; m[12] = -cx / half;
  m[1] = ly[0] / half; m[5] = ly[1] / half; m[9] = ly[2] / half; m[13] = -cy / half;
  m[2] = -d[0] / range; m[6] = -d[1] / range; m[10] = -d[2] / range; m[14] = near / range;
  m[15] = 1;
  return {
    shadow: {
      viewProjection: m, mapSize: o.mapSize, texelWorld: texel, depthBias: o.depthBias, normalBias: o.normalBias, fadeStart: o.fadeStart,
      draw: {
        handles: Uint32Array.from(casters, (i) => i.r.handle), lods: Uint8Array.from(casters, (i) => Math.min(255, i.r.lod)),
        parts: Uint16Array.from(casters, (i) => i.r.part),
      },
    },
    near, far, centre, ground,
  };
}
