/**
 * The worker side of the environment probes. The game frame is an opaque origin, so the only worker it can
 * start is one made from a Blob URL it creates itself; `env.ts` builds that Blob from this function's source
 * (`envWorkerSource`). So the function must be self-contained: no imports (types aside), no outer names, only
 * what a worker global offers. Each worker answers one command with one message and is then terminated.
 *
 * Commands and answers:
 *  - `ping`   -> `{ value: 'pong' }`;
 *  - `secure` -> `{ value: <the worker's isSecureContext> }`;
 *  - `sab`    -> `{ value: true }` if the SharedArrayBuffer arrived as one and its byte 0 reads 42, else `false`;
 *  - `webgl2` / `webgpu` -> `{ value: 'yes' }` or `{ no: <reason> }` (an OffscreenCanvas context in the worker).
 * Anything thrown, and a message the worker cannot deserialise, answers `{ error: message }`.
 */
import type { NoReason } from '../src/report.ts';

export type EnvWorkerCommand = { cmd: 'ping' } | { cmd: 'secure' } | { cmd: 'sab'; buf: SharedArrayBuffer } | { cmd: 'webgl2' } | { cmd: 'webgpu' };
export type EnvWorkerAnswer = { value: 'pong' | 'yes' | boolean } | { no: NoReason } | { error: string };

export function envWorkerMain(): void {
  const scope = self as unknown as {
    onmessage: ((e: MessageEvent<EnvWorkerCommand>) => void) | null;
    onmessageerror: (() => void) | null;
    isSecureContext: boolean;
    postMessage(m: EnvWorkerAnswer): void;
  };
  const say = (m: EnvWorkerAnswer): void => scope.postMessage(m);
  const fail = (e: unknown): void => say({ error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });

  async function webgpu(): Promise<EnvWorkerAnswer> {
    const gpu = (navigator as Partial<Navigator>).gpu;
    if (gpu === undefined) return { no: 'api-absent' };
    if (typeof OffscreenCanvas === 'undefined') return { no: 'no-offscreen-canvas' };
    const adapter = await gpu.requestAdapter();
    if (adapter === null) return { no: 'no-adapter' };
    const device = await adapter.requestDevice();
    try {
      const ctx = new OffscreenCanvas(4, 4).getContext('webgpu');
      if (ctx === null) return { no: 'no-context' };
      ctx.configure({ device, format: gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
      ctx.unconfigure();
      return { value: 'yes' };
    } finally {
      device.destroy();
    }
  }

  function webgl2(): EnvWorkerAnswer {
    if (typeof OffscreenCanvas === 'undefined') return { no: 'no-offscreen-canvas' };
    const gl = new OffscreenCanvas(4, 4).getContext('webgl2');
    if (gl === null) return { no: 'no-context' };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { value: 'yes' };
  }

  scope.onmessageerror = () => say({ error: 'messageerror in worker' });
  scope.onmessage = (e) => {
    const c = e.data;
    try {
      if (c.cmd === 'ping') say({ value: 'pong' });
      else if (c.cmd === 'secure') say({ value: scope.isSecureContext === true });
      else if (c.cmd === 'sab') say({ value: c.buf instanceof SharedArrayBuffer && new Uint8Array(c.buf)[0] === 42 });
      else if (c.cmd === 'webgl2') say(webgl2());
      else webgpu().then(say, fail);
    } catch (err) {
      fail(err);
    }
  };
}

/** The worker's script: the function's own source, called. */
export const envWorkerSource = (): string => `(${envWorkerMain.toString()})();`;
