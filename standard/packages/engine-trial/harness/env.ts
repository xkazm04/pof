/**
 * The environment probes, inside the game frame (sandboxed with exactly `allow-scripts`, so an opaque origin).
 * They measure what the frame can reach: storage, workers, rendering in a worker, shared memory, and what the
 * frame's own WebGL2 and WebGPU report. Each probe runs on its own, catches its own error and keeps the
 * browser's message, and is cut off after `ENV_PROBE_TIMEOUT_MS` as `{ error: 'timeout' }`, so one failing or
 * hanging probe never hides the others. They run one after another, in `ENV_FIELDS` order.
 *
 * Workers: an opaque origin can only start a worker from a Blob URL it made itself; every worker here is one,
 * running `envWorker.ts`, answering one command, then terminated.
 *
 * Test hooks (the harness's own tests only): `envHang=<field>` makes that probe never settle,
 * `envThrow=<field>` makes it throw `test hook: <field> threw`.
 */
import type { Availability, EnvFrameProbes } from '../src/report.ts';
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

const fromAnswer = (a: EnvWorkerAnswer): Availability =>
  'error' in a ? { error: a.error } : a.value === 'pong' ? 'yes' : a.value;

async function sharedArrayBuffer(signal: AbortSignal): Promise<Availability> {
  if (typeof SharedArrayBuffer === 'undefined') return 'no';
  const buf = new SharedArrayBuffer(8);
  new Uint8Array(buf)[0] = 42;
  const a = await askWorker({ cmd: 'sab', buf }, signal);
  if ('error' in a) return { error: a.error };
  return a.value === 'yes' ? 'yes' : { error: 'the buffer did not arrive in the worker as shared memory reading 42' };
}

function indexedDb(): Promise<Availability> | Availability {
  const factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB;
  if (factory === undefined) return 'no';
  const name = 'pof-trial-env-probe';
  return new Promise<Availability>((resolve) => {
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

async function blobWorker(signal: AbortSignal): Promise<Availability> {
  if (typeof Worker === 'undefined') return 'no';
  const a = await askWorker({ cmd: 'ping' }, signal);
  return 'error' in a ? { error: a.error } : a.value === 'pong' ? 'yes' : { error: `unexpected answer ${a.value}` };
}

async function inWorker(cmd: 'webgl2' | 'webgpu', signal: AbortSignal): Promise<Availability> {
  if (typeof Worker === 'undefined') return 'no';
  return fromAnswer(await askWorker({ cmd }, signal));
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
  if (gpu === undefined) return 'no';
  const adapter = await gpu.requestAdapter();
  if (adapter === null) return 'no';
  const info = (adapter as Partial<GPUAdapter>).info;
  return { vendor: info?.vendor ?? '', architecture: info?.architecture ?? '', features: [...adapter.features].sort() };
}

export async function runEnv(q: URLSearchParams): Promise<TrialEnvResult> {
  const t0 = performance.now();
  const hooks: Hooks = {};
  const hang = q.get('envHang');
  const thrown = q.get('envThrow');
  if (hang !== null) hooks.hang = hang;
  if (thrown !== null) hooks.throw = thrown;
  const probes: EnvFrameProbes = {
    // Reading two globals cannot hang or throw; they are taken as they are.
    origin: self.origin,
    crossOriginIsolated: self.crossOriginIsolated === true,
    sharedArrayBuffer: await guarded('sharedArrayBuffer', hooks, sharedArrayBuffer),
    indexedDb: await guarded('indexedDb', hooks, indexedDb),
    blobWorker: await guarded('blobWorker', hooks, blobWorker),
    offscreenWebgl2InWorker: await guarded('offscreenWebgl2InWorker', hooks, (s) => inWorker('webgl2', s)),
    offscreenWebgpuInWorker: await guarded('offscreenWebgpuInWorker', hooks, (s) => inWorker('webgpu', s)),
    webgl2: await guarded('webgl2', hooks, webgl2),
    webgpu: await guarded('webgpu', hooks, webgpu),
  };
  return { kind: ENV_RESULT_KIND, probes, ms: performance.now() - t0 };
}
