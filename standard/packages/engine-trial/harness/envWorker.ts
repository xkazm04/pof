/**
 * The worker side of the environment probes. The game frame is an opaque origin, so the only worker it can
 * start is one made from a Blob URL it creates itself; `env.ts` builds that Blob from this function's source
 * (`envWorkerSource`). So the function must be self-contained: no imports, no outer names, only what a worker
 * global offers. Each worker answers one command with one message and is then terminated by the frame.
 *
 * Commands: `ping` (answers `pong`); `sab` with a SharedArrayBuffer whose byte 0 is 42 (answers whether it
 * arrived as a SharedArrayBuffer that reads 42); `webgl2` and `webgpu` (an OffscreenCanvas context in the
 * worker). Answers are `{ value: 'yes' | 'no' | 'pong' }` or `{ error: message }`.
 */
export type EnvWorkerCommand = { cmd: 'ping' } | { cmd: 'sab'; buf: SharedArrayBuffer } | { cmd: 'webgl2' } | { cmd: 'webgpu' };
export type EnvWorkerAnswer = { value: 'yes' | 'no' | 'pong' } | { error: string };

export function envWorkerMain(): void {
  const scope = self as unknown as {
    onmessage: ((e: MessageEvent<EnvWorkerCommand>) => void) | null;
    postMessage(m: EnvWorkerAnswer): void;
  };
  const say = (m: EnvWorkerAnswer): void => scope.postMessage(m);
  const fail = (e: unknown): void => say({ error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });

  async function webgpu(): Promise<'yes' | 'no'> {
    const gpu = (navigator as Partial<Navigator>).gpu;
    if (gpu === undefined || typeof OffscreenCanvas === 'undefined') return 'no';
    const adapter = await gpu.requestAdapter();
    if (adapter === null) return 'no';
    const device = await adapter.requestDevice();
    try {
      const ctx = new OffscreenCanvas(4, 4).getContext('webgpu');
      if (ctx === null) return 'no';
      ctx.configure({ device, format: gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
      ctx.unconfigure();
      return 'yes';
    } finally {
      device.destroy();
    }
  }

  function webgl2(): 'yes' | 'no' {
    if (typeof OffscreenCanvas === 'undefined') return 'no';
    const gl = new OffscreenCanvas(4, 4).getContext('webgl2');
    if (gl === null) return 'no';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return 'yes';
  }

  scope.onmessage = (e) => {
    const c = e.data;
    try {
      if (c.cmd === 'ping') say({ value: 'pong' });
      else if (c.cmd === 'sab') say({ value: c.buf instanceof SharedArrayBuffer && new Uint8Array(c.buf)[0] === 42 ? 'yes' : 'no' });
      else if (c.cmd === 'webgl2') say({ value: webgl2() });
      else webgpu().then((value) => say({ value }), fail);
    } catch (err) {
      fail(err);
    }
  };
}

/** The worker's script: the function's own source, called. */
export const envWorkerSource = (): string => `(${envWorkerMain.toString()})();`;
