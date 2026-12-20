/**
 * The probe, inside the game frame. This document is sandboxed with exactly `allow-scripts` (by the host's
 * iframe attribute and by the server's CSP header), so it runs as an opaque origin with no storage; it uses
 * none. It talks to its parent only through one `postMessage`.
 *
 * Query: `executor=<ExecutorId>&api=<GraphicsApi>`. Sequence: build the probe scene, init, applyResources,
 * applyWorld, capture, checkCapture, and stats() against the scene's expected instances and triangles; then the
 * destroy step (revision 2), capture, check against its samples; then the presentation check: `render` the same
 * frame and, in the same task, read the canvas back through a 2D canvas and compare the samples' colours (not
 * applicable to the cpu executor, which presents nothing); then the conformance sequence (`conformance.ts`) on a
 * fresh executor of the same kind, with a new canvas for each of its inits, and the six texture fixtures' real texels
 * decoded by the decode worker for the first of the executor's targets (`worldClient.ts`); post one result;
 * destroy(). Any failed check or step fails the cell; a step not run (`notRun`) does not. A decode worker that does
 * not start fails the cell with `conformance: unsupported: decode worker: <why>` (no silent in-process fallback).
 * An executor that would compare no texel colour (`no-textures`, or `boundary-v1-drawing`, whose texture steps are not
 * run) starts no worker and gets zero-filled texels (`defaultTextures`), as before.
 *
 * Test hooks (for the harness's own tests, never used by a real run):
 *  - `hang=1`          use an executor whose `init` never settles, whatever `executor` says (the timeout path);
 *  - `registry=empty`  treat every executor id as unregistered (the `not-built` path).
 *
 * Query `probe=env` runs the environment probes (`env.ts`) instead and posts one `TrialEnvResult`.
 *
 * A factory that throws `NotBuiltError` (an executor whose build output is missing) also makes the cell `not-built`.
 */
import { CONFORMANCE_SIZE, PROBE_COLOR_TOLERANCE, TEXTURE_TARGETS, buildProbeScene, checkCapture, probeDestroyStep } from '@pof-std/engine-render3d';
import type {
  Executor, ExecutorId, ExecutorInfo, ExecutorStats, FrameRequest, GraphicsApi, ProbeFailure, ProbeSample,
} from '@pof-std/engine-render3d';
import type { CellStatus, Presentation } from '../src/report.ts';
import { defaultTextures, runConformance, type ConformanceStep } from './conformance.ts';
import { runEnv } from './env.ts';
import { EXECUTORS, NotBuiltError } from './registry.ts';
import { fixtureTextures, startDecodeWorker, withDecodeClock } from './worldClient.ts';

export const RESULT_KIND = 'pof.trial-probe-result';

export interface TrialFrameResult {
  kind: typeof RESULT_KIND;
  status: CellStatus;
  detail: string;
  failures: ProbeFailure[];
  info?: ExecutorInfo;
  stats?: ExecutorStats;
  /** The render step: the presented canvas against the samples' colours. */
  presentation?: Presentation;
  /** The conformance sequence, one entry per step. */
  conformance?: ConformanceStep[];
  /** `self.origin` as the frame sees it: `'null'` when the sandbox holds. */
  origin: string;
  ms: number;
}

const EXECUTOR_IDS: readonly string[] = ['playcanvas', 'poof', 'wgpu', 'cpu'];
const APIS: readonly string[] = ['webgl2', 'webgpu', 'cpu'];

function hangingExecutor(): Executor {
  const never = (): never => {
    throw new Error('hanging executor: init never settled');
  };
  return {
    init: () => new Promise(() => {}),
    applyResources: never,
    applyWorld: never,
    render: never,
    capture: never,
    stats: never,
    isLost: never,
    forceLoss: never,
    destroy: () => {},
  };
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  document.body.appendChild(canvas);
  return canvas;
}

/**
 * Calls render and, in the same task, draws the canvas into a 2D canvas and reads it back, then compares each
 * sample's colour within PROBE_COLOR_TOLERANCE. Answers the presentation verdict.
 */
function checkPresentation(exec: Executor, canvas: HTMLCanvasElement, f: FrameRequest, samples: readonly ProbeSample[]): Presentation {
  const r = exec.render(f);
  if (!r.drawn) return { status: 'fail', detail: `render: drawn: false: ${exec.stats().lastRenderError?.message ?? 'no reason given'}` };
  const w = canvas.width;
  const h = canvas.height;
  if (w !== f.viewport.width || h !== f.viewport.height) {
    return { status: 'fail', detail: `render: the canvas is ${w}x${h}, not the viewport ${f.viewport.width}x${f.viewport.height}` };
  }
  const read = document.createElement('canvas');
  read.width = w;
  read.height = h;
  const ctx = read.getContext('2d');
  if (!ctx) return { status: 'fail', detail: 'render: no 2D context to read the canvas back' };
  ctx.drawImage(canvas, 0, 0);
  const px = ctx.getImageData(0, 0, w, h).data;
  const off: string[] = [];
  for (const s of samples) {
    const p = (s.y * w + s.x) * 4;
    const got = [px[p], px[p + 1], px[p + 2]];
    if (got.some((v, i) => Math.abs(v - s.color[i]) > PROBE_COLOR_TOLERANCE)) off.push(`${s.name} ${got.join(',')} (expected ${s.color.join(',')})`);
  }
  if (off.length > 0) return { status: 'fail', detail: `render: the presented canvas differs: ${off.join('; ')}` };
  return { status: 'pass', detail: `${samples.length} samples presented within ${PROBE_COLOR_TOLERANCE}` };
}

/** The frame request for revision 2: the same view, without the destroyed handles in the locked list. */
function afterDestroyFrame(f: FrameRequest, destroyed: Uint32Array): FrameRequest {
  const next: FrameRequest = { ...f, frame: f.frame + 1, tick: f.tick + 1, resetHistory: false };
  if (f.draw) {
    const gone = new Set(destroyed);
    const keep: number[] = [];
    f.draw.handles.forEach((h, i) => {
      if (!gone.has(h)) keep.push(i);
    });
    next.draw = { handles: Uint32Array.from(keep, (i) => f.draw!.handles[i]), lods: Uint8Array.from(keep, (i) => f.draw!.lods[i]) };
  }
  return next;
}

async function probe(q: URLSearchParams, t0: number): Promise<TrialFrameResult> {
  const base: Pick<TrialFrameResult, 'kind' | 'failures' | 'origin'> = { kind: RESULT_KIND, failures: [], origin: self.origin };
  const done = (status: CellStatus, detail: string, extra: Partial<TrialFrameResult> = {}): TrialFrameResult => ({
    ...base,
    status,
    detail,
    ...extra,
    ms: performance.now() - t0,
  });

  const id = q.get('executor') ?? '';
  const api = q.get('api') ?? '';
  if (!APIS.includes(api)) return done('fail', `query: unknown api '${api}'`);
  const factory = q.get('hang') === '1'
    ? async () => hangingExecutor()
    : q.get('registry') === 'empty' || !EXECUTOR_IDS.includes(id)
      ? undefined
      : EXECUTORS[id as ExecutorId];
  if (!factory) return done('not-built', 'executor not registered');

  let step = 'create';
  let exec: Executor | undefined;
  try {
    exec = await factory();
    const scene = buildProbeScene();
    const canvas = canvasOf(scene.frame.viewport.width, scene.frame.viewport.height);

    step = 'init';
    const init = await exec.init({ canvas, api: api as GraphicsApi, width: canvas.width, height: canvas.height });
    if (!init.ok) {
      return init.reason === 'api-unavailable'
        ? done('unsupported', init.detail.trim() === '' ? 'init: api-unavailable' : init.detail)
        : done('fail', `init: init-failed: ${init.detail}`);
    }
    const info = init.info;

    step = 'applyResources';
    const res = await exec.applyResources(scene.resources);
    if (!res.ok) return done('fail', `applyResources: ${res.reason}: ${res.detail}`, { info });

    step = 'applyWorld';
    const w1 = exec.applyWorld(scene.world);
    if (!w1.ok) return done('fail', `applyWorld: refused ${w1.refusal.reason} at ${w1.refusal.index}`, { info });

    step = 'capture';
    const first = checkCapture(await exec.capture(scene.frame), scene.samples);
    const problems: string[] = [];
    const counted = exec.stats();
    if (counted.instances !== scene.expectedInstances || counted.triangles !== scene.expectedTriangles) {
      problems.push(`stats after the first capture: ${counted.instances} instances and ${counted.triangles} triangles, `
        + `not ${scene.expectedInstances} and ${scene.expectedTriangles}`);
    }

    step = 'applyWorld (destroy step)';
    const destroy = probeDestroyStep(scene);
    const w2 = exec.applyWorld(destroy.world);
    if (!w2.ok) {
      return done('fail', `applyWorld (destroy step): refused ${w2.refusal.reason} at ${w2.refusal.index}`, { info, failures: first });
    }

    step = 'capture (destroy step)';
    const second = checkCapture(await exec.capture(afterDestroyFrame(scene.frame, destroy.world.destroy.handles)), destroy.samples)
      .map((f) => ({ ...f, sample: `after-destroy/${f.sample}` }));

    step = 'render';
    const presentation: Presentation = api === 'cpu'
      ? { status: 'not-applicable', detail: 'the cpu executor is the reference and presents nothing' }
      : checkPresentation(exec, canvas, afterDestroyFrame(scene.frame, destroy.world.destroy.handles), destroy.samples);
    if (presentation.status === 'fail') problems.push(presentation.detail);

    step = 'stats';
    const stats = exec.stats();
    exec.destroy();

    step = 'conformance';
    let conformance: ConformanceStep[] | undefined;
    // A new canvas for every init of the sequence: a context lost on purpose (the forced-loss step) stays lost on its canvas.
    const conformanceInit = () => ({
      canvas: canvasOf(CONFORMANCE_SIZE, CONFORMANCE_SIZE), api: api as GraphicsApi, width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE,
    });
    const comparesTexels = !info.features.includes('no-textures') && !info.features.includes('boundary-v1-drawing');
    const decoder = comparesTexels ? await startDecodeWorker() : undefined;
    if (decoder === undefined) conformance = await runConformance(factory, conformanceInit, defaultTextures);
    else if (typeof decoder === 'string') problems.push(`conformance: unsupported: decode worker: ${decoder}`);
    else {
      try {
        // The chunk clients' wall clock: a worker that stops answering fails the cell with the reason, not with a page timeout.
        const textures = await fixtureTextures(withDecodeClock(decoder.service), TEXTURE_TARGETS.find((t) => info.textureTargets.includes(t)) ?? 'rgba8');
        conformance = await runConformance(factory, conformanceInit, () => textures);
      } finally {
        decoder.close();
      }
    }
    const broken = (conformance ?? []).filter((c) => !c.ok);
    if (broken.length > 0) problems.push(`conformance: ${broken.map((c) => `${c.name}: ${c.detail}`).join('; ')}`);

    const failures = [...first, ...second];
    if (failures.length > 0) {
      problems.unshift(`checkCapture: ${first.length} failure(s) at revision 1, ${second.length} after the destroy step`);
    }
    const extra = { info, stats, presentation, failures, ...(conformance === undefined ? {} : { conformance }) };
    return problems.length === 0 ? done('pass', '', extra) : done('fail', problems.join('; '), extra);
  } catch (e) {
    // A registered executor whose build output is missing is not built, not a failure.
    if (step === 'create' && e instanceof NotBuiltError) return done('not-built', e.message);
    return done('fail', `${step}: threw ${message(e)}`);
  } finally {
    try {
      exec?.destroy();
    } catch {
      // A throwing destroy does not change the verdict already taken.
    }
  }
}

const t0 = performance.now();
const query = new URLSearchParams(location.search);
if (query.get('probe') === 'env') void runEnv(query).then((r) => parent.postMessage(r, '*'));
else void probe(query, t0).then((r) => parent.postMessage(r, '*'));
