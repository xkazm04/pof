/**
 * `mode=timed` and `mode=present` of the world frame (Task 15a). No top-level side effect.
 *
 * `timed` (query `route=<id>` default `rural-fast`, `seconds=<s>` an optional cap, `width`/`height` default 1280 x
 * 720): settles at the route's start, then traverses the route in real time at the route's speed. Each animation
 * frame moves the camera along the route by the time elapsed since the traversal began (at eye height above the
 * cells' sim heightfields, looking along the segment), runs one runtime tick, and calls `render` on the visible
 * canvas. It records frame times, each frame over 100 ms with that tick's upload bytes and batches, cells shown from
 * a parent, the maxima beside the envelopes' ceilings, and whether the page stayed visible (a hidden page throttles
 * animation frames, so its timings are invalid). It is recorded, never a pass condition: it answers `pass` when the
 * traversal completed.
 *
 * `present` (query `view=<id>`, an entry id of the reference index such as `cliff-top-oblique` or `route-050`, or a
 * pose `x`, `y`, `z`, `yaw`, `pitch` as for `views`; `width`/`height` default 1920 x 1080): settles at the pose,
 * renders to the visible canvas at that size for at least ten animation frames, answers, and keeps the page and the
 * executor alive so the runner can screenshot the canvas. Nothing is released.
 */
import type { CameraPose, TickReport } from '@pof-std/engine-stream';
import { decodePhf1, groundHeightAt, wantedLevels, type Heightfield } from '@pof-std/engine-world';
import type { Measured } from '../src/phase2.ts';
import type { ReferenceIndex } from '../src/references.ts';
import { CAMERA } from '../src/views.ts';
import type { Run } from './world.ts';
import { hostRefs } from './worldClient.ts';
import { settleMeasured } from './worldMeter.ts';
import {
  LENS, assertCameraCell, intParam, openWorld, policyRecord, timeoutOf, type OpenedWorld,
} from './worldOpen.ts';
import { FIGURE_NOTES } from './worldRoute.ts';

/** A ceiling an envelope declares, or `not declared` when it names none for that figure. */
export type Ceiling = number | 'not declared';

/**
 * The two envelopes of the trial spec (`docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md`, section 7,
 * and plan decision D19). `desktop-reference-v1` declares a working set of 800 MiB and frame-time gates (p95 16.7 ms,
 * p99 25 ms) and no triangle, draw-call or instance ceiling; `phone-floor-v1` (proposed, not measured on any phone)
 * declares 400 MiB, at most 160 draw calls and about 400,000 triangles across passes, at 960 x 540. Neither declares
 * an instance or draw-group ceiling, or one for resident triangles.
 */
export const ENVELOPES = {
  desktop: { id: 'desktop-reference-v1', ledgerBytes: 838_860_800, drawCalls: 'not declared', submittedTriangles: 'not declared', frameP95Ms: 16.7, frameP99Ms: 25 },
  phoneFloor: { id: 'phone-floor-v1', ledgerBytes: 419_430_400, drawCalls: 160, submittedTriangles: 400_000, frameP95Ms: 'not declared', frameP99Ms: 'not declared' },
} as const satisfies Record<string, { id: string; ledgerBytes: Ceiling; drawCalls: Ceiling; submittedTriangles: Ceiling; frameP95Ms: Ceiling; frameP99Ms: Ceiling }>;

/** A maximum observed over the traversal, beside each envelope's ceiling for it. */
export interface EnvelopeFigure { max: Measured<number>; desktop: Ceiling; phoneFloor: Ceiling }

/**
 * An interval between two animation frames over 100 ms, attributed to the frame whose work filled it: the interval
 * from frame k's callback to frame k + 1's holds frame k's tick and render, so `frame` is k, and `metres`,
 * `uploadedBytes` and `batches` are frame k's.
 */
export interface SlowFrame {
  /** 0-based animation frame whose tick and render ran in the interval, the interval's length, and where frame k was on the route. */
  frame: number;
  ms: number;
  metres: number;
  /** Frame k's tick: upload bytes and batches (resource plus world) it applied. */
  uploadedBytes: number;
  batches: number;
}

/** One stretch of consecutive frames in which a cell was drawn coarser than the policy wants at that distance. */
export interface ParentEpisode {
  cell: { x: number; z: number };
  /** Frames it lasted, and the first of them. */
  frames: number;
  firstFrame: number;
  /** Levels as ranks: 0 the root, 1 the shard's coarse terrain, 2 the cell's coarse terrain, 3 the cell's detail. */
  wanted: number;
  /** The coarsest level drawn during the stretch. */
  shown: number;
}

export interface TimedResult {
  route: string;
  /** Metres per second (the route's speed), the route's length, and how far the traversal went before it ended. */
  speed: number;
  lengthMetres: number;
  metres: number;
  /** The `seconds` cap asked for, if any. */
  secondsCap: Measured<number>;
  width: number;
  height: number;
  /** Ticks of the settle at the route's start, before the clock starts. */
  startTicks: number;
  /** Animation frames of the traversal (the first has no frame time) and the wall time from the first to the last. */
  frames: number;
  ms: number;
  /**
   * Frame time percentiles (nearest rank) over every interval between consecutive animation frames of the traversal,
   * the first frames after the start settle included; `unmeasured` with fewer than two frames.
   */
  frameMs: { p50: Measured<number>; p95: Measured<number>; p99: Measured<number>; max: Measured<number> };
  /** Every frame over 100 ms. */
  slowFrames: SlowFrame[];
  /** `render` answered `drawn: false` on this many frames (the first error is in `renderError`). */
  undrawnFrames: number;
  renderError: Measured<string>;
  /**
   * Cells shown from a parent: on each frame where the runtime's `fallbackCells` is above 0, the terrain the trace
   * draws per cell against `wantedLevels` of the trace's camera cell. `cellFrames` sums cells over frames; `episodes`
   * counts every stretch; `longest` holds at most the 50 longest stretches. Terrain only: placements drawn at a coarser
   * LOD than wanted are not counted.
   */
  parentCells: { episodes: number; cellFrames: number; longest: ParentEpisode[] };
  /** The largest resident and submitted triangles and instances, the runtime's draw groups, and the executor's draw calls of its last pass. */
  envelope: {
    residentTriangles: EnvelopeFigure; submittedTriangles: EnvelopeFigure; residentInstances: EnvelopeFigure; submittedInstances: EnvelopeFigure;
    drawGroups: EnvelopeFigure; drawCalls: EnvelopeFigure; ledgerTotal: EnvelopeFigure;
  };
  /** Frame-time gates of the desktop envelope (the phone floor declares none). */
  frameGates: { desktopP95Ms: number; desktopP99Ms: number };
  /** `document.visibilityState` was `visible` on every frame; when false the frame times are invalid. */
  visibleThroughout: boolean;
  /** Distinct problems the runtime reported during the traversal, at most ten. */
  problems: string[];
  notes: string[];
}

export interface PresentResult {
  view: string;
  pose: CameraPose;
  width: number;
  height: number;
  /** Ticks the settle took, and the animation frames rendered after it (at least ten). */
  ticks: number;
  frames: number;
  /** Every frame answered `drawn: true`. */
  drawn: boolean;
  renderError: Measured<string>;
  /** The executor's last colour pass. */
  drawCalls: number;
  triangles: number;
  instances: number;
}

const SLOW_FRAME_MS = 100;
const PRESENT_FRAMES = 10;
const RANK = { root: 0, shard: 1, 'cell-coarse': 2, 'cell-detail': 3 } as const;

type Points = readonly (readonly [number, number])[];

function routeOf(w: OpenedWorld, id: string): { points: Points; speed: number; length: number } {
  const r = w.world.routes.find((x) => x.id === id);
  if (r === undefined) throw new Error(`the world has no route '${id}'`);
  let length = 0;
  for (let i = 1; i < r.points.length; i++) length += Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]);
  return { points: r.points, speed: r.speed, length };
}

/** The point `d` metres along the route (clamped to its ends) and the yaw of the segment it lies on. */
export function alongRoute(p: Points, d: number): { x: number; z: number; yaw: number } {
  let left = Math.max(0, d);
  let yaw = 0;
  for (let i = 1; i < p.length; i++) {
    const dx = p[i][0] - p[i - 1][0];
    const dz = p[i][1] - p[i - 1][1];
    const len = Math.hypot(dx, dz);
    if (len === 0) continue;
    yaw = Math.atan2(dx, dz);
    if (left <= len) return { x: p[i - 1][0] + (dx * left) / len, z: p[i - 1][1] + (dz * left) / len, yaw };
    left -= len;
  }
  const last = p[p.length - 1];
  return { x: last[0], z: last[1], yaw };
}

/**
 * The ground under the route: the sim heightfield of every cell the route passes through (sampled every half metre),
 * loaded through the runtime's shard loader and chunk source before the clock starts. `ground(x, z)` answers the last
 * height it found for a point whose cell was not loaded.
 */
async function routeGround(w: OpenedWorld, points: Points, length: number): Promise<(x: number, z: number) => number> {
  const g = w.world.grid;
  const cellOf = (x: number, z: number) => ({
    x: Math.min(g.cellsX - 1, Math.max(0, Math.floor((x - g.originX) / g.cellSize))), z: Math.min(g.cellsZ - 1, Math.max(0, Math.floor((z - g.originZ) / g.cellSize))),
  });
  const cells = new Map<string, { x: number; z: number }>();
  for (let d = 0; d <= length + 0.5; d += 0.5) {
    const at = alongRoute(points, d);
    const c = cellOf(at.x, at.z);
    cells.set(`${c.x},${c.z}`, c);
  }
  const fields = new Map<string, Heightfield>();
  for (const [key, c] of cells) {
    const shard = await w.shard(Math.floor(c.x / g.shardCells), Math.floor(c.z / g.shardCells));
    const cell = shard.cells.find((e) => e.x === c.x && e.z === c.z);
    if (cell === undefined) throw new Error(`timed: shard (${shard.x}, ${shard.z}) has no cell (${c.x}, ${c.z})`);
    const h = decodePhf1(await w.chunks.get(shard.resources[cell.sim.heightfield].sha256));
    if (!h.ok) throw new Error(`timed: the sim heightfield of cell (${c.x}, ${c.z}): ${h.reason}: ${h.detail}`);
    fields.set(key, h.value);
  }
  let last = 0;
  return (x, z) => {
    const c = cellOf(x, z);
    const h = fields.get(`${c.x},${c.z}`);
    if (h !== undefined) last = groundHeightAt(h, x - (g.originX + c.x * g.cellSize), z - (g.originZ + c.z * g.cellSize));
    return last;
  };
}

/** The value at quantile `q` of sorted `v` (nearest rank). */
const quantile = (v: readonly number[], q: number): number => v[Math.min(v.length - 1, Math.max(0, Math.ceil(q * v.length) - 1))];

/** Each cell's drawn terrain rank from the trace and its wanted rank from the policy, and the cells drawn coarser. */
function cellsFromParent(w: OpenedWorld): { x: number; z: number; wanted: number; shown: number }[] {
  const g = w.world.grid;
  const trace = w.runtime.trace();
  const shown = new Int8Array(g.cellsX * g.cellsZ).fill(-1);
  for (const i of trace.instances) {
    if (i.kind !== 'terrain') continue;
    const whole = i.level === 'root' || i.level === 'shard';
    const x0 = whole ? i.x * g.shardCells : i.x;
    const z0 = whole ? i.z * g.shardCells : i.z;
    const span = whole ? g.shardCells : 1;
    for (let z = z0; z < Math.min(z0 + span, g.cellsZ); z++) for (let x = x0; x < Math.min(x0 + span, g.cellsX); x++) shown[z * g.cellsX + x] = Math.max(shown[z * g.cellsX + x], RANK[i.level]);
  }
  const want = wantedLevels(g, trace.cameraCell, w.policy);
  const sx = Math.ceil(g.cellsX / g.shardCells);
  const out: { x: number; z: number; wanted: number; shown: number }[] = [];
  for (let z = 0; z < g.cellsZ; z++) {
    for (let x = 0; x < g.cellsX; x++) {
      const s = want.shards[Math.floor(z / g.shardCells) * sx + Math.floor(x / g.shardCells)];
      const wanted = s === 'cells' ? (want.detail[z * g.cellsX + x] ? 3 : 2) : s === 'shard' ? 1 : 0;
      const got = shown[z * g.cellsX + x];
      if (got >= 0 && got < wanted) out.push({ x, z, wanted, shown: got });
    }
  }
  return out;
}

const nextFrame = (): Promise<number> => new Promise((r) => requestAnimationFrame(r));

/** The size of the visible canvas from the query, or the mode's default. */
function sizeOf(q: URLSearchParams, width: number, height: number): { width: number; height: number } {
  return { width: intParam(q, 'width', width), height: intParam(q, 'height', height) };
}

export async function timed(q: URLSearchParams): Promise<Run> {
  const routeId = q.get('route') ?? 'rural-fast';
  const cap = q.has('seconds') ? Number(q.get('seconds')) : undefined;
  if (cap !== undefined && !(cap > 0)) throw new Error(`query: seconds must be a positive number, got '${q.get('seconds') ?? ''}'`);
  const size = sizeOf(q, 1280, 720);
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  const w = await openWorld(q, { size });
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  try {
    const r = routeOf(w, routeId);
    const ground = await routeGround(w, r.points, r.length);
    const poseAt = (d: number): CameraPose => {
      const at = alongRoute(r.points, d);
      return { x: at.x, y: ground(at.x, at.z) + CAMERA.eyeHeight, z: at.z, yaw: at.yaw, pitch: 0, ...LENS };
    };
    w.runtime.setCamera(poseAt(0));
    const start = await settleMeasured(w, () => {});
    if (!start.settled) throw new Error(`timed: the route's start did not settle: ${start.detail}`);

    const problems = new Set<string>();
    const intervals: number[] = [];
    const slowFrames: SlowFrame[] = [];
    let visible = document.visibilityState === 'visible';
    const onVisibility = (): void => {
      if (document.visibilityState !== 'visible') visible = false;
    };
    document.addEventListener('visibilitychange', onVisibility);
    const max = { residentTriangles: 0, submittedTriangles: 0, residentInstances: 0, submittedInstances: 0, drawGroups: 0, drawCalls: 0, ledgerTotal: 0 };
    const open = new Map<string, ParentEpisode>();
    const episodes: ParentEpisode[] = [];
    let cellFrames = 0;
    let undrawn = 0;
    let renderError: string | undefined;
    let frames = 0;
    let metres = 0;
    const endMetres = cap === undefined ? r.length : Math.min(r.length, cap * r.speed);
    const first = await nextFrame();
    let previous = first;
    let now = first;
    /** The previous frame's tick and position: the work that ran inside the interval ending at `now`. */
    let last: { frame: number; metres: number; tick: TickReport } | undefined;
    for (;;) {
      if (last !== undefined) {
        // The interval from the previous animation frame to this one holds the previous frame's tick and render.
        const ms = now - previous;
        intervals.push(ms);
        if (ms > SLOW_FRAME_MS) slowFrames.push({ frame: last.frame, ms, metres: last.metres, uploadedBytes: last.tick.uploadedBytes, batches: last.tick.batches });
      }
      metres = Math.min(endMetres, (r.speed * (now - first)) / 1000);
      w.runtime.setCamera(poseAt(metres));
      const tick: TickReport = await w.runtime.tick();
      for (const p of tick.problems) if (problems.size < 10) problems.add(p);
      const frame = w.runtime.frame(size, { cull: true });
      const drawn = w.executor.render(frame).drawn;
      const es = w.executor.stats();
      if (!drawn) {
        undrawn++;
        renderError ??= es.lastRenderError?.message ?? 'render answered drawn: false';
      }
      const rs = w.runtime.stats();
      max.residentTriangles = Math.max(max.residentTriangles, rs.resident.triangles);
      max.residentInstances = Math.max(max.residentInstances, rs.resident.instances);
      max.submittedTriangles = Math.max(max.submittedTriangles, rs.submitted.triangles);
      max.submittedInstances = Math.max(max.submittedInstances, rs.submitted.instances);
      max.drawGroups = Math.max(max.drawGroups, rs.submitted.drawGroups);
      max.drawCalls = Math.max(max.drawCalls, es.drawCalls);
      max.ledgerTotal = Math.max(max.ledgerTotal, w.ledger.total());
      // The trace is read only when the runtime counts a cell drawn coarser than wanted: reading it every frame
      // would add its own cost to the frame times being measured.
      const behind = new Map(rs.fallbackCells === 0 ? [] : cellsFromParent(w).map((c) => [`${c.x},${c.z}`, c]));
      cellFrames += behind.size;
      for (const [key, c] of behind) {
        const e = open.get(key);
        if (e === undefined) open.set(key, { cell: { x: c.x, z: c.z }, frames: 1, firstFrame: frames, wanted: c.wanted, shown: c.shown });
        else {
          e.frames++;
          e.shown = Math.min(e.shown, c.shown);
          e.wanted = Math.max(e.wanted, c.wanted);
        }
      }
      for (const [key, e] of open) {
        if (!behind.has(key)) {
          episodes.push(e);
          open.delete(key);
        }
      }
      if (document.visibilityState !== 'visible') visible = false;
      last = { frame: frames, metres, tick };
      frames++;
      if (metres >= endMetres) break;
      previous = now;
      now = await nextFrame();
    }
    document.removeEventListener('visibilitychange', onVisibility);
    episodes.push(...open.values());
    const sorted = [...intervals].sort((a, b) => a - b);
    const pct = (p: number): Measured<number> => (sorted.length === 0 ? 'unmeasured' : quantile(sorted, p));
    const fig = (v: number, desktop: Ceiling, phoneFloor: Ceiling): EnvelopeFigure => ({ max: frames === 0 ? 'unmeasured' : v, desktop, phoneFloor });
    const D = ENVELOPES.desktop;
    const P = ENVELOPES.phoneFloor;
    const result: TimedResult = {
      route: routeId, speed: r.speed, lengthMetres: r.length, metres, secondsCap: cap ?? 'unmeasured', width: size.width, height: size.height, startTicks: start.ticks,
      frames, ms: now - first, frameMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: sorted.length === 0 ? 'unmeasured' : sorted[sorted.length - 1] },
      slowFrames, undrawnFrames: undrawn, renderError: renderError ?? 'unmeasured',
      parentCells: { episodes: episodes.length, cellFrames, longest: [...episodes].sort((a, b) => b.frames - a.frames || a.firstFrame - b.firstFrame).slice(0, 50) },
      envelope: {
        residentTriangles: fig(max.residentTriangles, 'not declared', 'not declared'),
        submittedTriangles: fig(max.submittedTriangles, D.submittedTriangles, P.submittedTriangles),
        residentInstances: fig(max.residentInstances, 'not declared', 'not declared'),
        submittedInstances: fig(max.submittedInstances, 'not declared', 'not declared'),
        drawGroups: fig(max.drawGroups, 'not declared', 'not declared'),
        drawCalls: fig(max.drawCalls, D.drawCalls, P.drawCalls),
        ledgerTotal: fig(max.ledgerTotal, D.ledgerBytes, P.ledgerBytes),
      },
      frameGates: { desktopP95Ms: D.frameP95Ms, desktopP99Ms: D.frameP99Ms },
      visibleThroughout: visible, problems: [...problems], notes: [...FIGURE_NOTES],
    };
    const closing = await w.close();
    return { result: { ...base, status: closing.length === 0 ? 'pass' : 'fail', detail: closing.join('; '), timed: result } };
  } catch (e) {
    await w.close();
    throw e;
  }
}

/** The pose `present` shows: a reference entry's (by id), or the query's. */
async function presentPose(q: URLSearchParams, w: OpenedWorld): Promise<{ view: string; pose: CameraPose }> {
  const view = q.get('view');
  if (view === null) {
    const n = (k: string): number => {
      const v = Number(q.get(k));
      if (q.get(k) === null || !Number.isFinite(v)) throw new Error(`present: give view=<id> or a pose with a finite ${k}`);
      return v;
    };
    return { view: 'query', pose: { x: n('x'), y: n('y'), z: n('z'), yaw: n('yaw'), pitch: n('pitch'), ...LENS } };
  }
  const path = `${w.policy.id}/index.json`;
  const index = JSON.parse(new TextDecoder().decode(await hostRefs(timeoutOf(q)).get(path))) as ReferenceIndex;
  const entry = index.entries.find((e) => e.id === view);
  if (entry === undefined) throw new Error(`present: ${path} has no entry '${view}'`);
  return { view, pose: { ...entry.pose } };
}

export async function present(q: URLSearchParams): Promise<Run> {
  const size = sizeOf(q, 1920, 1080);
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  const w = await openWorld(q, { size });
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  try {
    const { view, pose } = await presentPose(q, w);
    w.runtime.setCamera(pose);
    const s = await settleMeasured(w, () => {});
    if (!s.settled) throw new Error(`present: ${view} did not settle: ${s.detail}`);
    assertCameraCell(w, pose, view);
    let drawn = true;
    let renderError: string | undefined;
    for (let i = 0; i < PRESENT_FRAMES; i++) {
      await nextFrame();
      if (!w.executor.render(w.runtime.frame(size, { cull: true })).drawn) {
        drawn = false;
        renderError ??= w.executor.stats().lastRenderError?.message ?? 'render answered drawn: false';
      }
    }
    // One more frame so the last submitted one is on screen before the runner looks.
    await nextFrame();
    const es = w.executor.stats();
    const result: PresentResult = {
      view, pose, width: size.width, height: size.height, ticks: s.ticks, frames: PRESENT_FRAMES, drawn, renderError: renderError ?? 'unmeasured',
      drawCalls: es.drawCalls, triangles: es.triangles, instances: es.instances,
    };
    // The page, the executor and the world stay alive for the screenshot: nothing is released here.
    return { result: { ...base, status: drawn ? 'pass' : 'fail', detail: drawn ? '' : `render: ${renderError ?? ''}`, present: result } };
  } catch (e) {
    await w.close();
    throw e;
  }
}
