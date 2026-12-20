/**
 * `mode=timed` and `mode=present` of the world frame (Task 15a). No top-level side effect.
 *
 * `timed` (query `route=<id>` default `rural-fast`, `seconds=<s>` an optional cap, `width`/`height` default 1280 x
 * 720): settles at the route's start, measures the display (its refresh interval over a short run of idle animation
 * frames, and the clock's resolution), then traverses the route in real time at the route's speed. Each animation
 * frame moves the camera along the route by the time elapsed since the traversal began (at eye height above the
 * cells' sim heightfields, looking along the segment), runs one runtime tick, plans the frame and calls `render` on
 * the visible canvas. It records two kinds of time that must not be read as one another: the INTERVALS between
 * animation frames, which are the display's (whole refresh intervals), and each frame's own times on the page's thread
 * (wall time, not CPU time): the tick's wall time, split into the runtime's own part (`spineMs`) and its time inside
 * the executor's batch application with what that waits for (`uploadWaitMs`), the plan and the render call. It also records each interval over 100 ms with that tick's
 * upload bytes and batches, cells shown from a parent, the maxima beside the envelopes' ceilings, and whether the page
 * stayed visible (a hidden page throttles animation frames, so its timings are invalid).
 *
 * It answers `fail` when a frame was not drawn (`undrawnFrames`), when the executor reported a GPU error after a frame
 * it had answered as drawn (`lateErrorFrames`), or when animation frames stopped (`stalled`); its figures are otherwise
 * recorded, never a pass condition of the phase. A late GPU error is kept by an executor only until the next `render`
 * is issued, so the loop reads `stats().lastRenderError` before each `render` (it then describes the previous frame)
 * and once more one frame after the last.
 *
 * `present` (query `view=<id>`, an entry id of the reference index such as `cliff-top-oblique` or `route-050`, or a
 * pose `x`, `y`, `z`, `yaw`, `pitch` as for `views`; `width`/`height` default 1920 x 1080; `look=<id>` gives the
 * runtime that look before it settles (`setLighting`, every other light value the look's and the bake's, so a look this
 * build lacks, or a world of catalog revision 1, fails by name), and `shadows=0` with it turns the shadow block off;
 * without `look` the frames are unlit; `tick=<n>` draws every frame at that simulation tick and alpha 0, so the material
 * time, and with it the water, is the same however long the settle took): settles at the pose,
 * renders to the visible canvas at that size for at least ten animation frames, answers, and keeps the page and the
 * executor alive so the runner can screenshot the canvas. Nothing is released. It fails on a frame not drawn and on a
 * late GPU error.
 *
 * Both modes have a no-frame watchdog: when no animation frame arrives for `NO_FRAME_MS` the mode ends and answers
 * `fail`, saying so and what `document.visibilityState` was, instead of leaving the runner to its timeout.
 *
 * Tests only: `noFrameMs=<n>` shortens the watchdog and `refreshFrames=<n>` the display sample.
 */
import type { LookId } from '@pof-std/engine-materials';
import type { CameraPose, TickReport } from '@pof-std/engine-stream';
import { decodePhf1, groundHeightAt, wantedLevels, type Heightfield } from '@pof-std/engine-world';
import type { Measured } from '../src/phase2.ts';
import type { ReferenceIndex } from '../src/references.ts';
import { CAMERA } from '../src/views.ts';
import type { Run } from './world.ts';
import { intervalShares, percentilesOf, quantile, type IntervalShare, type Percentiles } from './timedFigures.ts';
import { hostRefs, postProgress, progressEvery } from './worldClient.ts';
import { settleMeasured } from './worldMeter.ts';
import {
  LENS, assertCameraCell, intParam, openWorld, policyRecord, timeoutOf, type OpenedWorld, type PipelineRecord,
} from './worldOpen.ts';
import { FIGURE_NOTES } from './worldRoute.ts';

export type { IntervalShare, Percentiles } from './timedFigures.ts';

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
  /**
   * Ground distance in metres from the camera to the nearest point of the cell on the stretch's first frame (0 with the
   * camera inside the cell): how close the coarser terrain was when it first showed.
   */
  startMetres: number;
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
  /**
   * Animation frames of the traversal and the wall time from the first to the last. Frame k's work fills the interval
   * from frame k's callback to frame k + 1's, so there are `frames - 1` intervals and the last frame's work has none.
   */
  frames: number;
  ms: number;
  /**
   * The display and the clock, measured after the start settle and before the traversal's clock starts. `refreshMs`:
   * the median interval of `refreshSamples` consecutive animation frames with no work between them, the display's
   * refresh interval as this page sees it; `refreshMinMs` and `refreshMaxMs` say how steady those were.
   * `clockResolutionMs`: the smallest step `performance.now()` took, below which a time is rounding.
   */
  display: {
    refreshMs: Measured<number>; refreshMinMs: Measured<number>; refreshMaxMs: Measured<number>; refreshSamples: number; clockResolutionMs: Measured<number>;
  };
  /**
   * INTERVALS, quantised to the display's refresh interval: percentiles (nearest rank) over every interval between
   * consecutive animation frames of the traversal, the first frames after the start settle included. An interval is a
   * whole number of refresh intervals, so these say how many refreshes a frame took, not what the renderer cost.
   */
  frameMs: Percentiles;
  /**
   * The share of intervals that lasted one, two, and three or more refresh intervals (each interval over `refreshMs`,
   * rounded), over `intervals` intervals; `unmeasured` without intervals or without `refreshMs`.
   */
  intervalShare: Measured<IntervalShare>;
  /**
   * Per frame, in milliseconds of wall time on the page's thread, over every frame. None of them is CPU time, and the
   * GPU process's own time is in none of them.
   *  - `tickWallMs`: the awaited runtime tick from its call to its answer. It is not one kind of work: it is `spineMs`
   *    plus `uploadWaitMs`.
   *  - `uploadWaitMs`: the part of the tick the runtime spent in the executor (`TickReport.ms.upload`): the awaited
   *    `applyResources` of the tick's resource batch and its `applyWorld`. It is the executor's batch application (its
   *    uploads and GPU object creation, which differ per executor) INCLUDING what the executor waits for before it
   *    answers: on WebGPU the answer of its error scopes from the GPU process, during which the browser may run other
   *    tasks of the frame's event loop; on WebGL2 the synchronous `getError` after the batch. 0 on a tick with no batch.
   *  - `spineMs`: `tickWallMs` minus `uploadWaitMs`: the runtime's own part of the tick (the wanted set, the harvest,
   *    the levels, the world plan, starting requests). Wall time, so an upper bound on the spine's CPU work.
   *  - `planMs`: the runtime's frame plan (culling, LODs). `renderMs`: the executor's `render` call alone.
   *  - `totalMs`: `tickWallMs + planMs + renderMs`.
   *  - `harnessMs`: the harness's own reading per frame (the executor's and the runtime's `stats`, the parent-cell
   *    bookkeeping): inside the interval, and no part of the runtime or the renderer.
   */
  work: {
    tickWallMs: Percentiles; uploadWaitMs: Percentiles; spineMs: Percentiles; planMs: Percentiles; renderMs: Percentiles; totalMs: Percentiles; harnessMs: Percentiles;
  };
  /** Every frame over 100 ms. */
  slowFrames: SlowFrame[];
  /** `render` answered `drawn: false` on this many frames (the first error is in `renderError`). Above 0 the mode answers `fail`. */
  undrawnFrames: number;
  renderError: Measured<string>;
  /**
   * Frames `render` answered as drawn for which the executor reported a GPU error afterwards (read before the next
   * `render`, and one frame after the last), with the first three messages. Above 0 the mode answers `fail`: such a
   * frame was not shown as drawn, and its frame time is in the percentiles.
   */
  lateErrorFrames: number;
  lateErrors: string[];
  /**
   * Cells shown from a parent: on each frame where the runtime's `fallbackCells` is above 0 or the tick
   * reported a problem, the terrain the trace draws per cell against `wantedLevels` of the trace's camera cell. The
   * counts are a lower bound (a stretch on frames that were not gathered is missed). `cellFrames` sums those cells
   * over frames; `fallbackCellFrames` sums the runtime's own `fallbackCells` over every frame, for comparison;
   * `episodes` counts every stretch; `nearestMetres` is the smallest `startMetres` of any stretch gathered, the nearest
   * OBSERVED: the true nearest may be smaller, because a stretch that was never gathered could be nearer, so for the
   * true nearest distance it is an upper bound, not a lower one (`unmeasured` with none); `longest` holds at most the
   * 50 longest stretches. Terrain only: placements drawn at a
   * coarser LOD than wanted are not counted.
   */
  parentCells: { episodes: number; cellFrames: number; fallbackCellFrames: number; nearestMetres: Measured<number>; longest: ParentEpisode[] };
  /** The request concurrency and the decode workers the traversal ran with: the decode path sets how far streaming lags the camera. */
  pipeline: PipelineRecord;
  /**
   * The largest resident and submitted triangles and instances, the runtime's draw groups, and the executor's draw calls
   * of its last pass. `drawCalls` is each executor's own count and is not comparable across executors.
   */
  envelope: {
    residentTriangles: EnvelopeFigure; submittedTriangles: EnvelopeFigure; residentInstances: EnvelopeFigure; submittedInstances: EnvelopeFigure;
    drawGroups: EnvelopeFigure; drawCalls: EnvelopeFigure; ledgerTotal: EnvelopeFigure;
  };
  /** Frame-time gates of the desktop envelope (the phone floor declares none). */
  frameGates: { desktopP95Ms: number; desktopP99Ms: number };
  /** `document.visibilityState` was `visible` on every frame; when false the frame times are invalid. */
  visibleThroughout: boolean;
  /** No animation frame arrived within `NO_FRAME_MS`: the traversal ended there and the mode answers `fail`. */
  stalled: boolean;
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
  /** GPU errors the executor reported after a frame it had answered as drawn (read before the next render and after the last frame); any fails the mode. */
  lateErrors: string[];
  /** The executor's last colour pass. */
  drawCalls: number;
  triangles: number;
  instances: number;
  /** The look the frames were drawn in (`look=`); omitted for unlit frames. */
  look?: string;
  /** Pipelines or programs the executor compiled in its life (`stats().pipelines`); omitted when it does not count them. */
  pipelines?: number;
}

const SLOW_FRAME_MS = 100;
const PRESENT_FRAMES = 10;
/** Without an animation frame for this long, `timed` and `present` end and answer `fail`. */
export const NO_FRAME_MS = 5000;
/** Idle animation frames whose intervals give the display's refresh interval. */
export const REFRESH_SAMPLE_FRAMES = 60;
const RANK = { root: 0, shard: 1, 'cell-coarse': 2, 'cell-detail': 3 } as const;

/** What the timed figures are and are not, printed with them. */
export const TIMED_NOTES: readonly string[] = [
  'the timed table is one traversal per cell, in a fixed order, on one machine: no repeat, no cooldown between cells, one GPU process per browser',
  'the interval percentiles are quantised to the display\'s refresh interval: an interval lasts one, two or more refreshes, so a p95 of 16.7 against 16.9 ms is timer rounding, and a percentile flips when a few frames miss one refresh',
  'the per-frame times are wall time on the page\'s thread, not CPU time, and the GPU process\'s own time is in none of them; the tick\'s wall time is not one kind of work: it is the spine plus the upload wait',
  'upload wait is the executor\'s batch application inside the tick (applyResources and applyWorld: its uploads and GPU object creation, which differ per executor) including what it waits for before it answers: on WebGPU the error scopes\' answer from the GPU process, during which the browser may run other tasks, on WebGL2 the synchronous getError after the batch',
  'spine is the tick\'s wall time minus the upload wait: the runtime\'s own part of the tick, the same code for every executor; as wall time it is an upper bound on the spine\'s CPU work',
  'the counts of cells shown from a parent are a lower bound: gathered only on frames where the runtime counts a cell drawn coarser than wanted or the tick reports a problem, and terrain only; the nearest such cell is the nearest observed, and the true nearest may be smaller',
  'how far streaming lags the camera belongs to the decode path (one decode worker behind the requests in flight, detail last in the request order), not to the level policy\'s radii, which only set the lead',
  'an executor keeps a late GPU error only until the next render is issued: it is read before each render and one frame after the last, so an error that arrives later than that is not seen',
  'drawCalls is each executor\'s own count of its last colour pass and is not comparable across executors',
];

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

/** The smallest step `performance.now()` takes, from at most fifty steps or 50 ms of reading it. */
function clockResolution(): Measured<number> {
  let min = Infinity;
  let last = performance.now();
  const end = last + 50;
  for (let steps = 0; steps < 50;) {
    const t = performance.now();
    if (t > last) {
      min = Math.min(min, t - last);
      last = t;
      steps++;
    }
    if (t > end) break;
  }
  return Number.isFinite(min) ? min : 'unmeasured';
}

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

/** Ground distance from `(x, z)` to the nearest point of cell `c` (0 inside it). */
function cellDistance(w: OpenedWorld, c: { x: number; z: number }, x: number, z: number): number {
  const g = w.world.grid;
  const x0 = g.originX + c.x * g.cellSize;
  const z0 = g.originZ + c.z * g.cellSize;
  return Math.hypot(Math.max(x0 - x, 0, x - (x0 + g.cellSize)), Math.max(z0 - z, 0, z - (z0 + g.cellSize)));
}

/**
 * The next animation frame's timestamp, or undefined when none arrives within `noFrameMs` (the no-frame watchdog: a
 * hidden or stalled page stops delivering animation frames, and a timer still fires there).
 */
function nextFrame(noFrameMs: number): Promise<number | undefined> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      cancelAnimationFrame(id);
      resolve(undefined);
    }, noFrameMs);
    const id = requestAnimationFrame((t) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(t);
    });
  });
}

const noFrame = (noFrameMs: number, after: string): string => `no animation frame for ${noFrameMs / 1000} s ${after} (document.visibilityState: ${document.visibilityState})`;

/** The display's refresh interval over `samples` idle animation frames, and the clock's resolution. */
async function measureDisplay(samples: number, noFrameMs: number): Promise<TimedResult['display']> {
  const clockResolutionMs = clockResolution();
  const none: TimedResult['display'] = { refreshMs: 'unmeasured', refreshMinMs: 'unmeasured', refreshMaxMs: 'unmeasured', refreshSamples: 0, clockResolutionMs };
  let previous = await nextFrame(noFrameMs);
  if (previous === undefined) return none;
  const intervals: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t = await nextFrame(noFrameMs);
    if (t === undefined) break;
    intervals.push(t - previous);
    previous = t;
  }
  if (intervals.length === 0) return none;
  const s = [...intervals].sort((a, b) => a - b);
  return { refreshMs: quantile(s, 0.5), refreshMinMs: s[0], refreshMaxMs: s[s.length - 1], refreshSamples: s.length, clockResolutionMs };
}

/** The size of the visible canvas from the query, or the mode's default. */
function sizeOf(q: URLSearchParams, width: number, height: number): { width: number; height: number } {
  return { width: intParam(q, 'width', width), height: intParam(q, 'height', height) };
}

export async function timed(q: URLSearchParams): Promise<Run> {
  const routeId = q.get('route') ?? 'rural-fast';
  const cap = q.has('seconds') ? Number(q.get('seconds')) : undefined;
  if (cap !== undefined && !(cap > 0)) throw new Error(`query: seconds must be a positive number, got '${q.get('seconds') ?? ''}'`);
  const size = sizeOf(q, 1280, 720);
  const noFrameMs = intParam(q, 'noFrameMs', NO_FRAME_MS);
  const refreshFrames = intParam(q, 'refreshFrames', REFRESH_SAMPLE_FRAMES);
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  const w = await openWorld(q, { size });
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  try {
    const r = routeOf(w, routeId);
    postProgress('timed: the ground under the route');
    const ground = await routeGround(w, r.points, r.length);
    const poseAt = (d: number): CameraPose => {
      const at = alongRoute(r.points, d);
      return { x: at.x, y: ground(at.x, at.z) + CAMERA.eyeHeight, z: at.z, yaw: at.yaw, pitch: 0, ...LENS };
    };
    w.runtime.setCamera(poseAt(0));
    const start = await settleMeasured(w, () => {}, undefined, 'timed: the settle at the route\'s start');
    if (!start.settled) throw new Error(`timed: the route's start did not settle: ${start.detail}`);
    postProgress('timed: measuring the display');
    const display = await measureDisplay(refreshFrames, noFrameMs);

    const problems = new Set<string>();
    const intervals: number[] = [];
    const work = { tick: [] as number[], upload: [] as number[], spine: [] as number[], plan: [] as number[], render: [] as number[], total: [] as number[], harness: [] as number[] };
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
    let fallbackCellFrames = 0;
    let undrawn = 0;
    let renderError: string | undefined;
    let lateErrorFrames = 0;
    const lateErrors: string[] = [];
    /** The executor's account of the frame rendered before: a late GPU error it kept, and that pass's draw calls. */
    const readPrevious = (previousDrawn: boolean): void => {
      const es = w.executor.stats();
      max.drawCalls = Math.max(max.drawCalls, es.drawCalls);
      // A frame answered `drawn: false` named its error at once and is counted as undrawn; this is the error that came after `drawn: true`.
      if (previousDrawn && es.lastRenderError !== undefined) {
        lateErrorFrames++;
        if (lateErrors.length < 3) lateErrors.push(`frame ${es.lastRenderError.frame}: ${es.lastRenderError.message}`);
      }
    };
    let frames = 0;
    let metres = 0;
    let stalled = false;
    const endMetres = cap === undefined ? r.length : Math.min(r.length, cap * r.speed);
    const say = progressEvery();
    postProgress('timed: traverse');
    const first = await nextFrame(noFrameMs);
    let previous = first ?? 0;
    let now = first ?? 0;
    if (first === undefined) stalled = true;
    /** The previous frame's tick and position: the work that ran inside the interval ending at `now`. */
    let last: { frame: number; metres: number; tick: TickReport; drawn: boolean } | undefined;
    while (first !== undefined) {
      if (last !== undefined) {
        // The interval from the previous animation frame to this one holds the previous frame's tick and render.
        const ms = now - previous;
        intervals.push(ms);
        if (ms > SLOW_FRAME_MS) slowFrames.push({ frame: last.frame, ms, metres: last.metres, uploadedBytes: last.tick.uploadedBytes, batches: last.tick.batches });
      }
      metres = Math.min(endMetres, (r.speed * (now - first)) / 1000);
      const pose = poseAt(metres);
      say('timed: traverse', () => `frame ${frames}, ${Math.round(metres)} of ${Math.round(endMetres)} m`);
      w.runtime.setCamera(pose);
      const t0 = performance.now();
      const tick: TickReport = await w.runtime.tick();
      const t1 = performance.now();
      for (const p of tick.problems) if (problems.size < 10) problems.add(p);
      const frame = w.runtime.frame(size, { cull: true });
      const t2 = performance.now();
      // Before this frame's render the executor still describes the previous frame: its late error, if one arrived, is read now or never.
      if (last !== undefined) readPrevious(last.drawn);
      const t3 = performance.now();
      const drawn = w.executor.render(frame).drawn;
      const t4 = performance.now();
      if (!drawn) {
        undrawn++;
        renderError ??= w.executor.stats().lastRenderError?.message ?? 'render answered drawn: false';
      }
      const rs = w.runtime.stats();
      max.residentTriangles = Math.max(max.residentTriangles, rs.resident.triangles);
      max.residentInstances = Math.max(max.residentInstances, rs.resident.instances);
      max.submittedTriangles = Math.max(max.submittedTriangles, rs.submitted.triangles);
      max.submittedInstances = Math.max(max.submittedInstances, rs.submitted.instances);
      max.drawGroups = Math.max(max.drawGroups, rs.submitted.drawGroups);
      max.ledgerTotal = Math.max(max.ledgerTotal, w.ledger.total());
      fallbackCellFrames += rs.fallbackCells;
      // The trace is read only when the runtime counts a cell drawn coarser than wanted, or the tick reported a problem:
      // reading it every frame would add its own cost to the frame times being measured.
      const behind = new Map(rs.fallbackCells === 0 && tick.problems.length === 0 ? [] : cellsFromParent(w).map((c) => [`${c.x},${c.z}`, c]));
      cellFrames += behind.size;
      for (const [key, c] of behind) {
        const e = open.get(key);
        if (e === undefined) open.set(key, { cell: { x: c.x, z: c.z }, frames: 1, firstFrame: frames, startMetres: cellDistance(w, c, pose.x, pose.z), wanted: c.wanted, shown: c.shown });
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
      const t5 = performance.now();
      work.tick.push(t1 - t0);
      // What the runtime reports apart: the tick's time inside the executor (the awaited applyResources and applyWorld).
      // The rest of the tick's wall time is the runtime's own.
      work.upload.push(tick.ms.upload);
      work.spine.push(Math.max(0, t1 - t0 - tick.ms.upload));
      work.plan.push(t2 - t1);
      work.render.push(t4 - t3);
      work.total.push(t1 - t0 + (t2 - t1) + (t4 - t3));
      work.harness.push(t3 - t2 + (t5 - t4));
      last = { frame: frames, metres, tick, drawn };
      frames++;
      if (metres >= endMetres) break;
      previous = now;
      const next = await nextFrame(noFrameMs);
      if (next === undefined) {
        stalled = true;
        break;
      }
      now = next;
    }
    document.removeEventListener('visibilitychange', onVisibility);
    // One frame after the last: the last frame's late error, if any, has had the time the others had.
    if (last !== undefined) {
      if (!stalled && (await nextFrame(noFrameMs)) === undefined) stalled = true;
      readPrevious(last.drawn);
    }
    episodes.push(...open.values());
    const fig = (v: number, desktop: Ceiling, phoneFloor: Ceiling): EnvelopeFigure => ({ max: frames === 0 ? 'unmeasured' : v, desktop, phoneFloor });
    const D = ENVELOPES.desktop;
    const P = ENVELOPES.phoneFloor;
    const result: TimedResult = {
      route: routeId, speed: r.speed, lengthMetres: r.length, metres, secondsCap: cap ?? 'unmeasured', width: size.width, height: size.height, startTicks: start.ticks,
      frames, ms: first === undefined ? 0 : now - first, display, frameMs: percentilesOf(intervals), intervalShare: intervalShares(intervals, display.refreshMs),
      work: {
        tickWallMs: percentilesOf(work.tick), uploadWaitMs: percentilesOf(work.upload), spineMs: percentilesOf(work.spine), planMs: percentilesOf(work.plan), renderMs: percentilesOf(work.render), totalMs: percentilesOf(work.total), harnessMs: percentilesOf(work.harness),
      },
      slowFrames, undrawnFrames: undrawn, renderError: renderError ?? 'unmeasured', lateErrorFrames, lateErrors,
      parentCells: {
        episodes: episodes.length, cellFrames, fallbackCellFrames, nearestMetres: episodes.length === 0 ? 'unmeasured' : Math.min(...episodes.map((e) => e.startMetres)),
        longest: [...episodes].sort((a, b) => b.frames - a.frames || a.firstFrame - b.firstFrame).slice(0, 50),
      },
      pipeline: w.pipeline,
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
      visibleThroughout: visible, stalled, problems: [...problems], notes: [...FIGURE_NOTES, ...TIMED_NOTES],
    };
    postProgress('timed: release');
    const closing = await w.close();
    const why = [
      ...(stalled ? [noFrame(noFrameMs, `after ${frames} frames`)] : []),
      ...(undrawn > 0 ? [`${undrawn} frames were not drawn: ${renderError ?? ''}`] : []),
      ...(lateErrorFrames > 0 ? [`${lateErrorFrames} frames answered as drawn had a late GPU error: ${lateErrors[0] ?? ''}`] : []),
      ...closing,
    ];
    return { result: { ...base, status: why.length === 0 ? 'pass' : 'fail', detail: why.join('; '), timed: result } };
  } catch (e) {
    await w.close();
    throw e;
  }
}

/** The pose `present` shows: a reference entry's (by id), or the query's. */
export async function presentPose(q: URLSearchParams, w: OpenedWorld): Promise<{ view: string; pose: CameraPose }> {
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
  const noFrameMs = intParam(q, 'noFrameMs', NO_FRAME_MS);
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  const w = await openWorld(q, { size });
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  try {
    const { view, pose } = await presentPose(q, w);
    const look = q.get('look');
    if (look !== null) w.runtime.setLighting({ look: look as LookId, shadows: q.get('shadows') !== '0' });
    // A picture's material time is the view's, not however many ticks the settle took: the water looks the same on every run.
    const tick = q.has('tick') ? Number(q.get('tick')) : undefined;
    if (tick !== undefined && !(Number.isInteger(tick) && tick >= 0 && tick <= 0xffffffff)) throw new Error(`present: tick must be an integer in 0..4294967295, got '${q.get('tick') ?? ''}'`);
    w.runtime.setCamera(pose);
    const s = await settleMeasured(w, () => {}, undefined, `present: the settle at ${view}`);
    if (!s.settled) throw new Error(`present: ${view} did not settle: ${s.detail}`);
    assertCameraCell(w, pose, view);
    let drawn = true;
    let previousDrawn = false;
    let renderError: string | undefined;
    const lateErrors: string[] = [];
    /** A late GPU error of the frame rendered before, kept by the executor only until the next render. */
    const readLate = (): void => {
      const e = previousDrawn ? w.executor.stats().lastRenderError : undefined;
      if (e !== undefined && lateErrors.length < 3) lateErrors.push(`frame ${e.frame}: ${e.message}`);
    };
    postProgress('present: rendering', view);
    for (let i = 0; i < PRESENT_FRAMES; i++) {
      if ((await nextFrame(noFrameMs)) === undefined) throw new Error(noFrame(noFrameMs, `after ${i} frames`));
      readLate();
      const planned = w.runtime.frame(size, { cull: true });
      previousDrawn = w.executor.render(tick === undefined ? planned : { ...planned, tick, alpha: 0 }).drawn;
      if (!previousDrawn) {
        drawn = false;
        renderError ??= w.executor.stats().lastRenderError?.message ?? 'render answered drawn: false';
      }
    }
    // One more frame so the last submitted one is on screen before the runner looks, and its late error has arrived.
    if ((await nextFrame(noFrameMs)) === undefined) throw new Error(noFrame(noFrameMs, `after ${PRESENT_FRAMES} frames`));
    readLate();
    const es = w.executor.stats();
    const result: PresentResult = {
      view, pose, width: size.width, height: size.height, ticks: s.ticks, frames: PRESENT_FRAMES, drawn, renderError: renderError ?? 'unmeasured', lateErrors,
      drawCalls: es.drawCalls, triangles: es.triangles, instances: es.instances,
      ...(look === null ? {} : { look }), ...(es.pipelines === undefined ? {} : { pipelines: es.pipelines }),
    };
    const why = [...(drawn ? [] : [`render: ${renderError ?? ''}`]), ...(lateErrors.length === 0 ? [] : [`a late GPU error after a frame answered as drawn: ${lateErrors[0]}`])];
    // The page, the executor and the world stay alive for the screenshot: nothing is released here.
    return { result: { ...base, status: why.length === 0 ? 'pass' : 'fail', detail: why.join('; '), present: result } };
  } catch (e) {
    await w.close();
    throw e;
  }
}
