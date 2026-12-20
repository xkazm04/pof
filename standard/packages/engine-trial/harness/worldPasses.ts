/**
 * `mode=passes` of the world frame (phase 3 Task 10b): what each pass of a lit frame costs at one pose, measured through
 * the executor contract alone. No top-level side effect.
 *
 * Query: a pose as for `present` (`view=<id>` of the reference index, or `x`, `y`, `z`, `yaw`, `pitch`); `look=<id>`
 * (required: the runtime is given that look, its shadow block on); `frames=<n>` (default 200); `width`/`height`
 * (default 1920 x 1080); `executorConfig` as the registry reads it (`msaa4` for Poof's multisampling experiment).
 *
 * After the settle, before anything else is drawn in the look:
 *  - the first-frame stall: the first `render` of the lit frame, which compiles the look's pipelines (or links its
 *    programs) and the shadow pass's, timed as its call and as its work (the call, then a 1 x 1 capture that waits for
 *    the GPU), with the pipelines counted before and after; then the same for the first capture of that frame.
 * Then `frames` rounds, each in a fixed order, so drift touches every figure alike:
 *  - `sync`: a 1 x 1 capture of an empty unlit frame alone. A capture resolves only when the GPU has finished all work
 *    submitted before it (WebGPU maps its readback, WebGL2 reads pixels), so it is the fence the other figures use.
 *  - `shadowed`: `render` of the frame with its shadow block, then the fence; `plain`: the same frame without the block.
 *  - `capture`: a capture of the shadowed frame at the frame's size (colour, entity ids and depth, read back).
 *  - each `render` call alone, without the fence (the CPU side: planning, uploads and recording).
 * Medians (and p95) of each; the passes by difference of medians: shadow = shadowed - plain, colour = plain - sync,
 * id and readback = capture - shadowed. A difference of medians is an estimate, not a timer query: no figure here reads
 * a GPU clock. It also answers the executor's `stats()` after a shadowed render: the passes, the pipelines and the bytes.
 */
import type { LookId } from '@pof-std/engine-materials';
import type { ExecutorStats, FrameRequest } from '@pof-std/engine-render3d';
import { ortho } from '@pof-std/engine-render3d';
import type { CameraPose } from '@pof-std/engine-stream';
import type { Run } from './world.ts';
import { percentilesOf, type Percentiles } from './timedFigures.ts';
import { postProgress } from './worldClient.ts';
import { settleMeasured } from './worldMeter.ts';
import { assertCameraCell, intParam, openWorld, policyRecord } from './worldOpen.ts';
import { presentPose } from './worldTimed.ts';

export interface PassesResult {
  view: string;
  pose: CameraPose;
  look: string;
  width: number;
  height: number;
  frames: number;
  /** The first lit frame of this executor life: its `render` call and its work, and the pipelines it compiled. */
  firstFrame: { renderCallMs: number; renderWorkMs: number; pipelinesBefore: number; pipelinesAfter: number; captureMs: number; pipelinesAfterCapture: number };
  /** Milliseconds per round. */
  syncMs: Percentiles;
  shadowedMs: Percentiles;
  plainMs: Percentiles;
  captureMs: Percentiles;
  shadowedCallMs: Percentiles;
  plainCallMs: Percentiles;
  /** Differences of medians: an estimate of each pass's work. */
  estimate: { shadowMs: number; colourMs: number; idAndReadbackMs: number };
  /** `stats()` after a shadowed render. */
  stats: ExecutorStats;
}

const now = (): number => performance.now();
const median = (p: Percentiles): number => (typeof p.p50 === 'number' ? p.p50 : NaN);

export async function passes(q: URLSearchParams): Promise<Run> {
  const size = { width: intParam(q, 'width', 1920), height: intParam(q, 'height', 1080) };
  const frames = intParam(q, 'frames', 200);
  const look = q.get('look');
  if (look === null) throw new Error('passes: give look=<id>');
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  const w = await openWorld(q, { size });
  const base = { info: w.info, target: w.target, decode: w.decode, policy: policyRecord(w.policy) };
  try {
    const { view, pose } = await presentPose(q, w);
    w.runtime.setLighting({ look: look as LookId });
    w.runtime.setCamera(pose);
    const s = await settleMeasured(w, () => {}, undefined, `passes: the settle at ${view}`);
    if (!s.settled) throw new Error(`passes: ${view} did not settle: ${s.detail}`);
    assertCameraCell(w, pose, view);
    const ex = w.executor;
    const shadowed = w.runtime.frame(size, { cull: true });
    if (shadowed.shadow === undefined) throw new Error('passes: the runtime gave the frame no shadow block');
    const { shadow: _shadow, ...rest } = shadowed;
    const plain: FrameRequest = rest;
    const sync: FrameRequest = {
      frame: shadowed.frame, tick: shadowed.tick, alpha: 0, view: shadowed.view, projection: ortho(-1, 1, -1, 1, 1, 2), viewport: { width: 1, height: 1 },
      resetHistory: false, draw: { handles: new Uint32Array(0), lods: new Uint8Array(0) },
    };
    const drawn = (f: FrameRequest): void => {
      if (!ex.render(f).drawn) throw new Error(`passes: render answered drawn: false: ${ex.stats().lastRenderError?.message ?? ''}`);
    };
    // The fence's own target is made before anything is timed.
    await ex.capture(sync);

    postProgress('passes: the first lit frame', view);
    const pipelinesBefore = ex.stats().pipelines ?? 0;
    let t = now();
    drawn(shadowed);
    const renderCallMs = now() - t;
    await ex.capture(sync);
    const renderWorkMs = now() - t;
    const pipelinesAfter = ex.stats().pipelines ?? 0;
    t = now();
    await ex.capture(shadowed);
    const firstCaptureMs = now() - t;
    const pipelinesAfterCapture = ex.stats().pipelines ?? 0;

    const m = { sync: [] as number[], shadowed: [] as number[], plain: [] as number[], capture: [] as number[], shadowedCall: [] as number[], plainCall: [] as number[] };
    for (let i = 0; i < frames; i++) {
      if (i % 20 === 0) postProgress(`passes: round ${i + 1} of ${frames}`, view);
      t = now();
      await ex.capture(sync);
      m.sync.push(now() - t);
      t = now();
      drawn(shadowed);
      m.shadowedCall.push(now() - t);
      await ex.capture(sync);
      m.shadowed.push(now() - t);
      t = now();
      drawn(plain);
      m.plainCall.push(now() - t);
      await ex.capture(sync);
      m.plain.push(now() - t);
      t = now();
      await ex.capture(shadowed);
      m.capture.push(now() - t);
    }
    drawn(shadowed);
    const stats = ex.stats();
    const p = {
      syncMs: percentilesOf(m.sync), shadowedMs: percentilesOf(m.shadowed), plainMs: percentilesOf(m.plain), captureMs: percentilesOf(m.capture),
      shadowedCallMs: percentilesOf(m.shadowedCall), plainCallMs: percentilesOf(m.plainCall),
    };
    const result: PassesResult = {
      view, pose, look, ...size, frames,
      firstFrame: { renderCallMs, renderWorkMs, pipelinesBefore, pipelinesAfter, captureMs: firstCaptureMs, pipelinesAfterCapture },
      ...p,
      estimate: {
        shadowMs: median(p.shadowedMs) - median(p.plainMs), colourMs: median(p.plainMs) - median(p.syncMs), idAndReadbackMs: median(p.captureMs) - median(p.shadowedMs),
      },
      stats,
    };
    await w.close();
    return { result: { ...base, status: 'pass', detail: '', passes: result } };
  } catch (e) {
    await w.close();
    throw e;
  }
}
