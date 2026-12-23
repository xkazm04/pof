/**
 * What a failed allocation leaves behind, on a WebGL2 context that is a fake: every call answers, nothing is drawn, and
 * a test says which error the next check finds. PlayCanvas itself runs for real on top of it.
 */
import { describe, expect, it } from 'vitest';
import { buildProbeScene } from '@pof-std/engine-render3d';
import { createPlayCanvasExecutor } from '../src/index.ts';

const OUT_OF_MEMORY = 0x505;

function fakeContext() {
  const live = new Set<{ kind: string }>();
  const errors: number[] = [];
  let next = 1;
  const own: Record<string | symbol, unknown> = { NO_ERROR: 0, drawingBufferWidth: 4096, drawingBufferHeight: 4096 };
  own.getError = () => errors.shift() ?? 0;
  own.isContextLost = () => false;
  own.getExtension = () => null;
  own.getSupportedExtensions = () => [];
  own.getContextAttributes = () => ({ alpha: false, antialias: false, depth: true, stencil: false });
  own.getShaderPrecisionFormat = () => ({ precision: 23, rangeMin: 127, rangeMax: 127 });
  own.getParameter = () => 4096;
  own.getProgramParameter = (_: unknown, name: unknown) => (name === gl.LINK_STATUS ? true : 0); // no active uniform or attribute
  own.getShaderParameter = () => true;
  own.checkFramebufferStatus = () => gl.FRAMEBUFFER_COMPLETE;
  const constants = new Map<string, number>();
  const gl = new Proxy(own, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (/^[A-Z0-9_]+$/.test(k)) {
        if (!constants.has(k)) constants.set(k, 100000 + next++);
        return constants.get(k);
      }
      if (k.startsWith('create')) {
        return () => {
          const x = { kind: k.slice(6) };
          live.add(x);
          return x;
        };
      }
      if (k.startsWith('delete')) return (x: { kind: string }) => void live.delete(x);
      return () => undefined;
    },
  }) as unknown as WebGL2RenderingContext;
  /** What the canvas's drawing buffer was granted. */
  const size = (width: number, height: number): void => {
    own.drawingBufferWidth = width;
    own.drawingBufferHeight = height;
  };
  const held = (kind: string): number => [...live].filter((x) => x.kind === kind).length;
  return { gl, errors, held, size };
}

/** An initialised executor on a fake context, holding the probe scene. */
async function started() {
  const f = fakeContext();
  const canvas = {
    width: 256, height: 256, style: {}, getContext: () => f.gl, getBoundingClientRect: () => ({ width: 256, height: 256 }), addEventListener: () => {}, removeEventListener: () => {},
  } as unknown as HTMLCanvasElement;
  const ex = createPlayCanvasExecutor();
  expect(await ex.init({ api: 'webgl2', width: 256, height: 256, canvas })).toMatchObject({ ok: true });
  const s = buildProbeScene();
  expect(await ex.applyResources(s.resources)).toMatchObject({ ok: true });
  expect(ex.applyWorld(s.world)).toMatchObject({ ok: true });
  return { f, ex, frame: s.frame, instanceGpu: () => ex.stats().resourceBytes.instanceGpu, targetsGpu: () => ex.stats().resourceBytes.captureTargetsGpu };
}

describe('a frame that fails on WebGL2', () => {
  it('a render out of memory gives its instance buffers back, and the next one makes its own and draws', async () => {
    const { f, ex, frame, instanceGpu } = await started();
    f.errors.push(OUT_OF_MEMORY);
    expect(ex.render({ ...frame, frame: 1 })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 1, message: 'GL error 0x505 while drawing to the canvas' });
    expect(instanceGpu()).toBe(0);
    const buffers = f.held('Buffer');
    expect(ex.render({ ...frame, frame: 2 })).toEqual({ drawn: true });
    expect(instanceGpu()).toBeGreaterThan(0);
    expect(f.held('Buffer')).toBeGreaterThan(buffers);
    f.errors.push(OUT_OF_MEMORY);
    expect(ex.render({ ...frame, frame: 3 })).toEqual({ drawn: false });
    expect(f.held('Buffer')).toBe(buffers); // deleted, not only forgotten
    ex.destroy();
  });

  it('a capture out of memory gives its targets back, and leaves the next render clean', async () => {
    const { f, ex, frame, instanceGpu, targetsGpu } = await started();
    f.errors.push(OUT_OF_MEMORY);
    await expect(ex.capture(frame)).rejects.toThrow('capture failed: GL error 0x505 while drawing');
    expect([instanceGpu(), targetsGpu()]).toEqual([0, 0]);
    const held = [f.held('Buffer'), f.held('Texture')];
    expect(ex.render({ ...frame, frame: 2 })).toEqual({ drawn: true });
    f.errors.push(OUT_OF_MEMORY);
    await expect(ex.capture(frame)).rejects.toThrow('capture failed: GL error 0x505 while drawing');
    expect([f.held('Buffer'), f.held('Texture')]).toEqual(held); // deleted, not only forgotten
    ex.destroy();
  });

  it('a drawing buffer the browser made smaller than the frame is refused, naming both sizes', async () => {
    const { f, ex, frame } = await started();
    f.size(256, 200);
    expect(ex.render({ ...frame, frame: 3 })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 3, message: 'the browser gave the canvas a 256x200 drawing buffer for a 256x256 frame' });
    f.size(256, 256);
    expect(ex.render({ ...frame, frame: 4 })).toEqual({ drawn: true });
    ex.destroy();
  });
});
