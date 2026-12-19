/**
 * The environment probes, inside the game frame (sandboxed with exactly `allow-scripts`, so an opaque origin).
 * They measure what the frame can reach: storage, workers, rendering in a worker, shared memory, and what the
 * frame's own WebGL2 and WebGPU report. Each probe runs on its own, catches its own error and keeps the
 * browser's message, and is cut off after `ENV_PROBE_TIMEOUT_MS` as `{ error: 'timeout' }`, so one failing or
 * hanging probe never hides the others. They run one after another, in `ENV_FIELDS` order. A rendering probe
 * that answers no records why (`{ no: NoReason }`).
 *
 * Workers: an opaque origin can only start a worker from a Blob URL it made itself; every worker here is one,
 * running `envWorker.ts`, answering one command, then terminated.
 *
 * Test hooks (the harness's own tests only): `envHang=<field>` makes that probe never settle,
 * `envThrow=<field>` makes it throw `test hook: <field> threw`.
 */
import type { TextureTarget } from '@pof-std/engine-render3d';
import type { EnvFrameProbes, TextureTargetsProbe } from '../src/report.ts';
import { envWorkerSource, type EnvWorkerAnswer, type EnvWorkerCommand } from './envWorker.ts';

export const ENV_RESULT_KIND = 'pof.trial-env-result';
export const ENV_PROBE_TIMEOUT_MS = 5000;

export interface TrialEnvResult {
  kind: typeof ENV_RESULT_KIND;
  probes: EnvFrameProbes;
  ms: number;
}

type Failed = { error: string };

const message = (e: unknown): string => {
  if (!(e instanceof Error) && !(e instanceof DOMException)) return String(e);
  const text = e.message.trim();
  if (e.name === 'Error') return text === '' ? 'Error' : text;
  return text === '' ? e.name : `${e.name}: ${text}`;
};

interface Hooks { hang?: string; throw?: string }

/** Runs one probe under its own timeout; the signal aborts when the timeout wins, so the probe can clean up. */
async function guarded<T>(name: string, hooks: Hooks, fn: (signal: AbortSignal) => Promise<T> | T): Promise<T | Failed> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Failed>((resolve) => {
    timer = setTimeout(() => {
      abort.abort();
      resolve({ error: 'timeout' });
    }, ENV_PROBE_TIMEOUT_MS);
  });
  const run = async (): Promise<T | Failed> => {
    try {
      if (hooks.hang === name) return await new Promise<never>(() => {});
      if (hooks.throw === name) throw new Error(`test hook: ${name} threw`);
      return await fn(abort.signal);
    } catch (e) {
      return { error: message(e) };
    }
  };
  try {
    return await Promise.race([run(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Starts a Blob URL worker, sends one command, resolves its one answer; terminates it on answer, error or abort. */
function askWorker(command: EnvWorkerCommand, signal: AbortSignal): Promise<EnvWorkerAnswer> {
  const url = URL.createObjectURL(new Blob([envWorkerSource()], { type: 'text/javascript' }));
  let worker: Worker | undefined;
  const done = (): void => {
    worker?.terminate();
    URL.revokeObjectURL(url);
  };
  return new Promise<EnvWorkerAnswer>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    worker = new Worker(url);
    worker.onmessage = (e: MessageEvent<EnvWorkerAnswer>) => resolve(e.data);
    worker.onerror = (e: ErrorEvent) => {
      e.preventDefault();
      reject(new Error(`worker error: ${e.message || 'no message'}`));
    };
    worker.onmessageerror = () => reject(new Error('worker messageerror: the answer could not be deserialised'));
    worker.postMessage(command);
  }).finally(done);
}

type Plain = EnvFrameProbes['blobWorker'];
const NO_WORKER = 'Worker is absent in the frame';
const unexpected = (a: EnvWorkerAnswer): Failed => ({ error: `unexpected worker answer ${JSON.stringify(a)}` });

async function sharedArrayBuffer(signal: AbortSignal): Promise<Plain> {
  if (typeof SharedArrayBuffer === 'undefined') return 'no';
  const buf = new SharedArrayBuffer(8);
  new Uint8Array(buf)[0] = 42;
  const a = await askWorker({ cmd: 'sab', buf }, signal);
  if ('error' in a) return { error: a.error };
  if ('value' in a && a.value === true) return 'yes';
  if ('value' in a && a.value === false) return { error: 'the buffer did not arrive in the worker as shared memory reading 42' };
  return unexpected(a);
}

function indexedDb(): Promise<Plain> | Plain {
  const factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB;
  if (factory === undefined) return 'no';
  const name = 'pof-trial-env-probe';
  return new Promise<Plain>((resolve) => {
    const req = factory.open(name, 1);
    req.onsuccess = () => {
      req.result.close();
      factory.deleteDatabase(name);
      resolve('yes');
    };
    req.onerror = () => resolve({ error: req.error ? message(req.error) : 'open failed with no error' });
    req.onblocked = () => resolve({ error: 'open blocked' });
  });
}

async function blobWorker(signal: AbortSignal): Promise<Plain> {
  if (typeof Worker === 'undefined') return 'no';
  const a = await askWorker({ cmd: 'ping' }, signal);
  if ('error' in a) return { error: a.error };
  return 'value' in a && a.value === 'pong' ? 'yes' : unexpected(a);
}

async function workerSecureContext(signal: AbortSignal): Promise<EnvFrameProbes['workerSecureContext']> {
  if (typeof Worker === 'undefined') return { error: NO_WORKER };
  const a = await askWorker({ cmd: 'secure' }, signal);
  if ('error' in a) return { error: a.error };
  return 'value' in a && typeof a.value === 'boolean' ? a.value : unexpected(a);
}

async function offscreenWebgl2InWorker(signal: AbortSignal): Promise<EnvFrameProbes['offscreenWebgl2InWorker']> {
  if (typeof Worker === 'undefined') return { error: NO_WORKER };
  const a = await askWorker({ cmd: 'webgl2' }, signal);
  if ('error' in a) return { error: a.error };
  if ('no' in a && (a.no === 'no-offscreen-canvas' || a.no === 'no-context')) return { no: a.no };
  return 'value' in a && a.value === 'yes' ? 'yes' : unexpected(a);
}

async function offscreenWebgpuInWorker(signal: AbortSignal): Promise<EnvFrameProbes['offscreenWebgpuInWorker']> {
  if (typeof Worker === 'undefined') return { error: NO_WORKER };
  const a = await askWorker({ cmd: 'webgpu' }, signal);
  if ('error' in a) return { error: a.error };
  if ('no' in a) return { no: a.no };
  return a.value === 'yes' ? 'yes' : unexpected(a);
}

function webgl2(): EnvFrameProbes['webgl2'] {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null) return 'no';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const unmasked: unknown = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : undefined;
    const masked: unknown = gl.getParameter(gl.RENDERER);
    const renderer = typeof unmasked === 'string' && unmasked !== '' ? unmasked : typeof masked === 'string' ? masked : '';
    return { renderer, parallelShaderCompile: gl.getExtension('KHR_parallel_shader_compile') !== null };
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

async function webgpu(): Promise<EnvFrameProbes['webgpu']> {
  const gpu = (navigator as Partial<Navigator>).gpu;
  if (gpu === undefined) return { no: 'api-absent' };
  const adapter = await gpu.requestAdapter();
  if (adapter === null) return { no: 'no-adapter' };
  const info = (adapter as Partial<GPUAdapter>).info;
  return { vendor: info?.vendor ?? '', architecture: info?.architecture ?? '', features: [...adapter.features].sort() };
}

/** The order a run prefers texture targets (engine-stream's TARGET_ORDER, restated: the probe imports no runtime). */
const TARGETS: readonly TextureTarget[] = ['bc7', 'astc4x4', 'etc2', 'rgba8'];
const GL_EXTENSIONS: readonly [string, TextureTarget][] = [
  ['EXT_texture_compression_bptc', 'bc7'], ['WEBGL_compressed_texture_astc', 'astc4x4'], ['WEBGL_compressed_texture_etc', 'etc2'],
];
const GPU_FEATURES: readonly [string, TextureTarget][] = [
  ['texture-compression-bc', 'bc7'], ['texture-compression-astc', 'astc4x4'], ['texture-compression-etc2', 'etc2'],
];
const inOrder = (found: ReadonlySet<TextureTarget>): TextureTarget[] => TARGETS.filter((t) => found.has(t));

/**
 * The texture targets each API offers in this frame: WebGL2 from raw `getExtension` calls (rgba8 always, when there is
 * a context; none without one), WebGPU from the adapter's features (rgba8 always), or 'no-adapter'.
 */
async function textureTargets(): Promise<TextureTargetsProbe> {
  const gl = document.createElement('canvas').getContext('webgl2');
  const webgl2 = new Set<TextureTarget>();
  if (gl !== null) {
    try {
      webgl2.add('rgba8');
      for (const [ext, t] of GL_EXTENSIONS) if (gl.getExtension(ext) !== null) webgl2.add(t);
    } finally {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
  const gpu = (navigator as Partial<Navigator>).gpu;
  const adapter = gpu === undefined ? null : await gpu.requestAdapter();
  if (adapter === null) return { webgl2: inOrder(webgl2), webgpu: 'no-adapter' };
  const webgpu = new Set<TextureTarget>(['rgba8']);
  for (const [feature, t] of GPU_FEATURES) if (adapter.features.has(feature)) webgpu.add(t);
  return { webgl2: inOrder(webgl2), webgpu: inOrder(webgpu) };
}

export async function runEnv(q: URLSearchParams): Promise<TrialEnvResult> {
  const t0 = performance.now();
  const hooks: Hooks = {};
  const hang = q.get('envHang');
  const thrown = q.get('envThrow');
  if (hang !== null) hooks.hang = hang;
  if (thrown !== null) hooks.throw = thrown;
  const probes: EnvFrameProbes = {
    // Reading three globals cannot hang or throw; they are taken as they are.
    origin: self.origin,
    crossOriginIsolated: self.crossOriginIsolated === true,
    secureContext: self.isSecureContext === true,
    workerSecureContext: await guarded('workerSecureContext', hooks, workerSecureContext),
    sharedArrayBuffer: await guarded('sharedArrayBuffer', hooks, sharedArrayBuffer),
    indexedDb: await guarded('indexedDb', hooks, indexedDb),
    blobWorker: await guarded('blobWorker', hooks, blobWorker),
    offscreenWebgl2InWorker: await guarded('offscreenWebgl2InWorker', hooks, offscreenWebgl2InWorker),
    offscreenWebgpuInWorker: await guarded('offscreenWebgpuInWorker', hooks, offscreenWebgpuInWorker),
    webgl2: await guarded('webgl2', hooks, webgl2),
    webgpu: await guarded('webgpu', hooks, webgpu),
    textureTargets: await guarded('textureTargets', hooks, textureTargets),
  };
  return { kind: ENV_RESULT_KIND, probes, ms: performance.now() - t0 };
}
