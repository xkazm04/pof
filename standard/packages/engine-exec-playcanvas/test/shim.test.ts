/**
 * The shim rule: `src/pcShim.ts` is the only file that touches PlayCanvas internals, and every call it makes is
 * listed in `SHIM_CALLS` with why it is needed and what it risks. An internal is anything outside the public
 * declarations of the pinned `playcanvas@2.25.0`:
 *  - an underscore-prefixed member, by dot (`x._foo`) or by bracket with a string literal (`x['_foo']`);
 *  - `.impl`, `.wgpu`, `.passEncoder`, `setReleaseSourceAfterUpload`, `initFromGpuDevice`, and three members the
 *    declarations carry without any documentation, so without a promise: `.initWebGpu`, `.contextLost` and the
 *    `extCompressedTexture*` flags (tagged `@ignore` on the WebGL2 device, bare on the WebGPU one);
 *  - an export, or a member read, called or assigned by name, that `playcanvas.d.ts` tags `@ignore` or `@private` (or
 *    declares `private`). The member check is by name, not by type: a name tagged on one class and public on the
 *    class this package actually calls it on is listed in `EXEMPT` with that receiver, checked by hand;
 *  - a string literal that is exactly such a name (a tagged member, an underscore name, a forbidden name): a computed
 *    key (`x[k]` with `k = 'render'`, or a table of flag names) reads a member as surely as a dot does. A literal that
 *    is such a name by coincidence is listed in `LITERAL_EXEMPT` with what it really is.
 *
 * What the scan does not see: a destructuring (`const { render } = app`) and a key built at run time. The first is
 * used here on purpose, only on receivers that are not PlayCanvas objects, and says so where it is used.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as shim from '../src/pcShim.ts';
import {
  PINNED_PLAYCANVAS, SHIM_CALLS, SHIM_RELIANCES, deviceContextLost, initWebgpuDevice, layerForwardDrawCalls, limitWebglMipLevels, loseWebglContext,
  releaseTextureSources, trackedGpuBytes, versionRefusal, webgpuCompression, webgpuDeviceOf,
} from '../src/pcShim.ts';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const DTS = createRequire(import.meta.url).resolve('playcanvas/build/playcanvas.d.ts');
const FORBIDDEN = ['.impl', '.wgpu', 'setReleaseSourceAfterUpload', 'initFromGpuDevice', '.passEncoder', '.initWebGpu', '.contextLost', 'extCompressedTexture'];
/** The forbidden names as a string literal would spell them (a computed key). */
const FORBIDDEN_KEYS = /^(?:impl|wgpu|passEncoder|setReleaseSourceAfterUpload|initFromGpuDevice|initWebGpu|contextLost|extCompressedTexture\w*)$/;
/** String literals that equal a tagged PlayCanvas member name by coincidence, with what each really is. */
const LITERAL_EXEMPT: Record<string, string> = {
  srgb: 'a key of TextureCommand (engine-render3d), in a Pick<> type; no PlayCanvas receiver',
  webgl2: 'the api name of ExecutorInit and the context id given to canvas.getContext; no PlayCanvas receiver',
  camera: 'the component type name given to Entity#addComponent (public), not a member read',
  texture: 'the kind of a release command (engine-render3d); no PlayCanvas receiver',
};
/** A property access whose name starts with an underscore: `x._foo`, `x?._foo`. */
const UNDERSCORE_ACCESS = /\??\.\s*_[A-Za-z0-9_$]/;
/** A bracket access whose string-literal key starts with an underscore (run on `literalsMarked`): `x['_foo']`. */
const UNDERSCORE_BRACKET = /\[\s*'_'/;

/**
 * Names tagged `@ignore` / `@private` on some PlayCanvas class but called here only on a receiver whose own
 * declaration is public (each checked in playcanvas.d.ts 2.25.0), or on a receiver that is not PlayCanvas at all.
 */
const EXEMPT: Record<string, string> = {
  buffer: 'ArrayBufferView#buffer (the typed arrays of instance storage and readback); no PlayCanvas receiver',
  add: 'Set#add on this executor\'s own sets; no PlayCanvas receiver',
  addComponent: 'Entity#addComponent, public',
  apply: 'RenderWorld#apply from @pof-std/engine-render3d; no PlayCanvas receiver',
  decRefCount: 'Mesh (RefCountedObject#decRefCount), public',
  incRefCount: 'Mesh (RefCountedObject#incRefCount), public',
  destroyed: 'BatchGate#destroyed from src/lives.ts; no PlayCanvas receiver',
  destroy: 'destroy() on MeshInstance, VertexBuffer, IndexBuffer, Material, Texture, RenderTarget, AppBase, GraphicsDevice: all public',
  end: 'Lives#end from src/lives.ts; no PlayCanvas receiver',
  frame: 'FrameRequest#frame from @pof-std/engine-render3d; no PlayCanvas receiver',
  get: 'Map#get on this executor\'s own maps; no PlayCanvas receiver',
  getExtension: 'WebGL2RenderingContext#getExtension, the browser API on the context this executor creates',
  id: 'Layer#id (public), and the ids of boundary commands and of this executor\'s draw groups (its id-pass MeshInstance)',
  init: 'AppBase#init, public',
  isContextLost: 'WebGL2RenderingContext#isContextLost, the browser API on the context this executor creates',
  map: 'Array#map on boundary command arrays; no PlayCanvas receiver',
  on: 'GraphicsDevice (EventHandler#on), public',
  removeMeshInstances: 'Layer#removeMeshInstances, public',
  renderTarget: 'CameraComponent#renderTarget setter, public',
  scene: 'AppBase#scene, public',
  scope: 'GraphicsDevice#scope (readonly, public)',
  resolve: 'ScopeSpace#resolve (device.scope), public',
  srgb: 'FLAG.srgb from src/shaders.ts (a role bit); no PlayCanvas receiver',
  textures: 'MaterialCommand#textures (engine-render3d) and this executor\'s own material record; no PlayCanvas receiver',
  update: 'Mesh#update and Material#update, public',
  viewport: 'FrameRequest#viewport from @pof-std/engine-render3d; no PlayCanvas receiver',
  view: 'RenderWorld#view from @pof-std/engine-render3d; no PlayCanvas receiver',
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.ts$/.test(name) ? [p] : [];
  });
}

const withoutComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

const LITERAL = /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g;

/** Comments dropped; each string literal becomes `'_'` if its text starts with an underscore, else `''`. */
const literalsMarked = (src: string): string => withoutComments(src).replace(LITERAL, (l) => (l[1] === '_' ? "'_'" : "''"));

/** The code with comments and string literals blanked, so prose and messages cannot trip the scan. */
const codeOnly = (src: string): string =>
  withoutComments(src).replace(LITERAL, "''");

/** What playcanvas.d.ts keeps out of its public API: tagged top-level declarations and tagged member names. */
function internalsOf(dts: string): { exports: Set<string>; members: Set<string> } {
  const exports = new Set<string>();
  const members = new Set<string>();
  let doc: string | null = null;
  let tagged = false;
  const TAG = /@ignore\b|@private\b/;
  for (const line of dts.split('\n')) {
    const t = line.trim();
    if (doc !== null) {
      doc += t;
      if (t.endsWith('*/')) {
        tagged = TAG.test(doc);
        doc = null;
      }
      continue;
    }
    if (t.startsWith('/**')) {
      if (t.endsWith('*/')) tagged = TAG.test(t);
      else doc = t;
      continue;
    }
    if (t === '') continue;
    let m: RegExpExecArray | null;
    if ((m = /^\s+(?:static\s+)?private\s+(?:readonly\s+)?(\w+)/.exec(line))) members.add(m[1]);
    else if ((m = /^declare (?:abstract )?(?:class|function|const|let|var|type|interface) (\w+)/.exec(line))) {
      if (tagged) exports.add(m[1]);
    } else if ((m = /^\s+(?:static\s+)?(?:readonly\s+)?(?:get\s+|set\s+)?(\w+)\s*[(:?<]/.exec(line))) {
      if (tagged) members.add(m[1]);
    }
    tagged = false;
  }
  return { exports, members };
}

const INTERNALS = internalsOf(readFileSync(DTS, 'utf8'));

/** Offending fragments of `src`, as `line: text (why)`. */
function offences(src: string, internals = INTERNALS): string[] {
  const out: string[] = [];
  literalsMarked(src).split('\n').forEach((line, i) => {
    if (UNDERSCORE_BRACKET.test(line)) out.push(`${i + 1}: ${line.trim()} (bracket _ access)`);
  });
  const stripped = withoutComments(src);
  // A string literal that is exactly an internal's name: a computed key reads the member without a dot.
  stripped.split('\n').forEach((line, i) => {
    for (const l of line.match(LITERAL) ?? []) {
      const text = l.slice(1, -1);
      const named = (internals.members.has(text) && !Object.hasOwn(LITERAL_EXEMPT, text)) || /^_[A-Za-z0-9_$]+$/.test(text) || FORBIDDEN_KEYS.test(text);
      if (named) out.push(`${i + 1}: ${line.trim()} (the string ${l} names a PlayCanvas internal: a computed key)`);
    }
  });
  for (const m of stripped.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]playcanvas['"]/g)) {
    for (const raw of m[1].split(',')) {
      const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0];
      if (name && internals.exports.has(name)) out.push(`import ${name} (tagged @ignore/@private in playcanvas.d.ts)`);
    }
  }
  codeOnly(src).split('\n').forEach((line, i) => {
    if (UNDERSCORE_ACCESS.test(line)) out.push(`${i + 1}: ${line.trim()}`);
    for (const f of FORBIDDEN) if (line.includes(f)) out.push(`${i + 1}: ${line.trim()} (${f})`);
    // Every member access by name, read, call or assignment alike (`device.gl` is as internal as `app.render()`).
    for (const m of line.matchAll(/(?<!\.)\.\s*([A-Za-z$][\w$]*)/g)) {
      if (internals.members.has(m[1]) && !Object.hasOwn(EXEMPT, m[1])) {
        out.push(`${i + 1}: ${line.trim()} (.${m[1]} is tagged @ignore/@private in playcanvas.d.ts)`);
      }
    }
  });
  return out;
}

describe('engine-exec-playcanvas shim boundary', () => {
  it('reads a real list of internals from the pinned playcanvas.d.ts', () => {
    // Known internals of 2.25.0, as anchors: if these vanish, the parser broke, not the rule.
    for (const e of ['ForwardRenderer', 'Camera', 'pixelFormatInfo']) expect(INTERNALS.exports.has(e), e).toBe(true);
    expect(INTERNALS.members.has('render')).toBe(true); // AppBase#render is @ignore
    for (const e of ['AppBase', 'Mesh', 'MeshInstance', 'ShaderMaterial', 'Texture']) expect(INTERNALS.exports.has(e), e).toBe(false);
  });

  it('only pcShim.ts touches PlayCanvas internals', () => {
    const files = sourceFiles(SRC).filter((f) => !f.endsWith('pcShim.ts'));
    expect(files.length).toBeGreaterThan(0);
    const found = files.flatMap((f) => offences(readFileSync(f, 'utf8')).map((o) => `${f}:${o}`));
    expect(found).toEqual([]);
  });

  it('the scan bites: it flags each forbidden form', () => {
    expect(offences('const n = layer._forwardDrawCalls;')).toHaveLength(1);
    expect(offences('const n = layer?._x;')).toHaveLength(1);
    // A bracket with an underscore literal is caught twice: as a bracket access and as a literal naming an internal.
    expect(offences("const n = layer['_forwardDrawCalls'];")).toHaveLength(2);
    expect(offences('const n = device?.["_vram"].totalUsed;')).toHaveLength(2);
    // A computed key: the name travels as a string, through a variable or a table.
    expect(offences("const k = 'render'; const f = app[k];")).toHaveLength(1);
    expect(offences("const k = '_vram'; const n = device[k];")).toHaveLength(1);
    expect(offences("const FLAGS = { bc7: 'extCompressedTextureS3TC' }; const on = device[FLAGS.bc7];")).toHaveLength(1);
    expect(offences("const lost = device['contextLost'];")).toHaveLength(1);
    expect(offences('const lost = device.contextLost; await device.initWebGpu(a, b);')).toHaveLength(2);
    expect(offences("entity.addComponent('camera', {}); const api = 'webgl2';")).toEqual([]); // LITERAL_EXEMPT, with their reasons
    for (const f of FORBIDDEN) expect(offences(`x${f.startsWith('.') ? f : `.${f}`}(y);`).length).toBeGreaterThan(0);
    expect(offences("import { AppBase, pixelFormatInfo } from 'playcanvas';")).toHaveLength(1);
    expect(offences("import type { ForwardRenderer } from 'playcanvas';")).toHaveLength(1);
    expect(offences('g.app.render();')).toHaveLength(2); // .app (tagged on another class) and .render (AppBase#render)
    // Reads count as much as calls and assignments.
    expect(offences('const gl = device.gl;')).toHaveLength(1);
    expect(offences('const f = texture.releaseSources;')).toHaveLength(1);
    expect(offences('const n = device?.gl.drawingBufferWidth;')).toHaveLength(1);
    expect(offences('const xs = [...rest]; const h = 0.5;')).toEqual([]);
    expect(offences('mesh.update(); layer.removeMeshInstances([mi]);')).toEqual([]);
    expect(offences("const s = 'a._b .impl x[\"_y\"]'; // x._y app.render()")).toEqual([]);
  });

  it('every shim call and every reliance is listed with a reason and a risk', () => {
    for (const c of [...SHIM_CALLS, ...SHIM_RELIANCES]) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.why.length).toBeGreaterThan(10);
      expect(c.risk.length).toBeGreaterThan(10);
    }
    expect(new Set(SHIM_CALLS.map((c) => c.name)).size).toBe(SHIM_CALLS.length);
    // The three the final review found unlisted: the WebGPU device start, the loss flag, the compression flags.
    expect(SHIM_CALLS.map((c) => c.name)).toEqual(expect.arrayContaining(['initWebgpuDevice', 'deviceContextLost', 'webgpuCompression']));
    expect(SHIM_RELIANCES.map((c) => c.name)).toEqual(['wgslVaryingPassThrough']);
  });

  it('every function pcShim.ts exports is a listed shim call, and every listed call exists; the version refusal is the one other export', () => {
    const exported = Object.entries(shim).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
    expect(exported).toEqual([...SHIM_CALLS.map((c) => c.name), 'versionRefusal'].sort());
  });

  it('refuses any PlayCanvas version but the pinned one, naming both', () => {
    expect(PINNED_PLAYCANVAS).toBe('2.25.0');
    expect(versionRefusal('2.25.0')).toBeUndefined();
    for (const other of ['2.25.1', '2.26.0', '2.25.0-beta.1', '', undefined]) {
      const refusal = versionRefusal(other as string);
      expect(refusal, String(other)).toContain('2.25.0');
      expect(refusal, String(other)).toContain(String(other === '' ? "''" : other));
    }
  });

  it('the three WebGPU and loss reads answer undefined, never a guess, when PlayCanvas no longer has them', async () => {
    expect(deviceContextLost({} as never)).toBeUndefined();
    expect(deviceContextLost({ contextLost: 'yes' } as never)).toBeUndefined();
    expect(deviceContextLost({ contextLost: false } as never)).toBe(false);
    expect(deviceContextLost({ contextLost: true } as never)).toBe(true);
    expect(webgpuCompression({} as never)).toBeUndefined();
    expect(webgpuCompression({ extCompressedTextureS3TC: true, extCompressedTextureASTC: false } as never)).toBeUndefined(); // one flag gone
    expect(webgpuCompression({ extCompressedTextureS3TC: true, extCompressedTextureASTC: false, extCompressedTextureETC: false } as never)).toEqual({ bc: true, astc: false, etc2: false });
    const calls: unknown[][] = [];
    const device = { initWebGpu: async (...a: unknown[]) => { calls.push(a); return device; } };
    await initWebgpuDevice(device as never);
    expect(calls).toEqual([[undefined, undefined]]); // no glslang or twgsl URL: every shader comes with WGSL
    await expect(initWebgpuDevice({} as never)).rejects.toThrow(/initWebGpu/);
  });

  it('a shim read that finds nothing answers undefined, never a number', () => {
    expect(layerForwardDrawCalls({} as never)).toBeUndefined();
    expect(layerForwardDrawCalls({ _forwardDrawCalls: 3 } as never)).toBe(3);
    expect(trackedGpuBytes({} as never)).toBeUndefined();
    expect(trackedGpuBytes({ _vram: {} } as never)).toBeUndefined();
    expect(trackedGpuBytes({ _vram: { totalUsed: 1234 } } as never)).toBe(1234);
    expect(webgpuDeviceOf({} as never)).toBeUndefined();
    expect(webgpuDeviceOf({ wgpu: {} } as never)).toBeUndefined();
    const gpuDevice = { pushErrorScope: () => {} };
    expect(webgpuDeviceOf({ wgpu: gpuDevice } as never)).toBe(gpuDevice);
  });

  it('loseWebglContext asks the browser extension, and does nothing where the extension is absent', () => {
    let lost = 0;
    const asked: string[] = [];
    const gl = (ext: unknown) => ({ getExtension: (n: string) => (asked.push(n), ext) }) as unknown as WebGL2RenderingContext;
    loseWebglContext(gl({ loseContext: () => lost++ }));
    loseWebglContext(gl(null));
    expect([lost, asked]).toEqual([1, ['WEBGL_lose_context', 'WEBGL_lose_context']]);
  });

  it('releaseTextureSources asks PlayCanvas to drop the texture\'s level sources once uploaded, and reports whether it could', () => {
    let asked = 0;
    expect(releaseTextureSources({ setReleaseSourceAfterUpload: () => asked++ } as never)).toBe(true);
    expect(asked).toBe(1);
    expect(releaseTextureSources({} as never)).toBe(false);
  });

  it('limitWebglMipLevels sets base 0 and max levels - 1 on the texture\'s own GL object and restores the 2D binding', () => {
    const calls: unknown[][] = [];
    const glTexture = { gl: 'mine' };
    const before = { gl: 'pcs' };
    const gl = {
      TEXTURE_2D: 1, TEXTURE_BINDING_2D: 2, TEXTURE_BASE_LEVEL: 3, TEXTURE_MAX_LEVEL: 4,
      getParameter: (p: number) => (calls.push(['get', p]), before),
      bindTexture: (t: number, x: unknown) => calls.push(['bind', t, x]),
      texParameteri: (t: number, p: number, v: number) => calls.push(['param', t, p, v]),
    } as unknown as WebGL2RenderingContext;
    expect(limitWebglMipLevels(gl, { impl: { _glTexture: glTexture } } as never, 3)).toBe(true);
    expect(calls).toEqual([['get', 2], ['bind', 1, glTexture], ['param', 1, 3, 0], ['param', 1, 4, 2], ['bind', 1, before]]);
    calls.length = 0;
    expect(limitWebglMipLevels(gl, { impl: {} } as never, 3)).toBe(false);
    expect(limitWebglMipLevels(gl, {} as never, 3)).toBe(false);
    expect(calls).toEqual([]);
  });
});
