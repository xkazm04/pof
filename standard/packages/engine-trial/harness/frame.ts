/**
 * The probe, inside the game frame. This document is sandboxed with exactly `allow-scripts` (by the host's
 * iframe attribute and by the server's CSP header), so it runs as an opaque origin with no storage; it uses
 * none. It talks to its parent only through one `postMessage`.
 *
 * Query: `executor=<ExecutorId>&api=<GraphicsApi>`. Sequence: build the probe scene, init, applyResources,
 * applyWorld, capture, checkCapture; then the destroy step (revision 2), capture, check against its samples;
 * post one result; destroy().
 *
 * Test hooks (for the harness's own tests, never used by a real run):
 *  - `hang=1`          use an executor whose `init` never settles, whatever `executor` says (the timeout path);
 *  - `registry=empty`  treat every executor id as unregistered (the `not-built` path).
 *
 * Query `probe=env` runs the environment probes (`env.ts`) instead and posts one `TrialEnvResult`.
 *
 * A factory that throws `NotBuiltError` (an executor whose build output is missing) also makes the cell `not-built`.
 */
import { buildProbeScene, checkCapture, probeDestroyStep } from '@pof-std/engine-render3d';
import type {
  Executor, ExecutorId, ExecutorInfo, ExecutorStats, FrameRequest, GraphicsApi, ProbeFailure,
} from '@pof-std/engine-render3d';
import type { CellStatus } from '../src/report.ts';
import { runEnv } from './env.ts';
import { EXECUTORS, NotBuiltError } from './registry.ts';

export const RESULT_KIND = 'pof.trial-probe-result';

export interface TrialFrameResult {
  kind: typeof RESULT_KIND;
  status: CellStatus;
  detail: string;
  failures: ProbeFailure[];
  info?: ExecutorInfo;
  stats?: ExecutorStats;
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
    destroy: () => {},
  };
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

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
    const canvas = document.createElement('canvas');
    canvas.width = scene.frame.viewport.width;
    canvas.height = scene.frame.viewport.height;
    document.body.appendChild(canvas);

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

    step = 'applyWorld (destroy step)';
    const destroy = probeDestroyStep(scene);
    const w2 = exec.applyWorld(destroy.world);
    if (!w2.ok) {
      return done('fail', `applyWorld (destroy step): refused ${w2.refusal.reason} at ${w2.refusal.index}`, { info, failures: first });
    }

    step = 'capture (destroy step)';
    const second = checkCapture(await exec.capture(afterDestroyFrame(scene.frame, destroy.world.destroy.handles)), destroy.samples)
      .map((f) => ({ ...f, sample: `after-destroy/${f.sample}` }));

    step = 'stats';
    const stats = exec.stats();
    const failures = [...first, ...second];
    if (failures.length === 0) return done('pass', '', { info, stats });
    return done('fail', `checkCapture: ${first.length} failure(s) at revision 1, ${second.length} after the destroy step`, { info, stats, failures });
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
