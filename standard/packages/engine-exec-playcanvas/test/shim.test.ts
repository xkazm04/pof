/**
 * The shim rule: `src/pcShim.ts` is the only file that touches PlayCanvas internals, and every call it makes is
 * listed in `SHIM_CALLS` with why it is needed and what it risks. An internal is anything outside the public
 * declarations of the pinned `playcanvas@2.25.0`:
 *  - an underscore-prefixed member, by dot (`x._foo`) or by bracket with a string literal (`x['_foo']`);
 *  - `.impl`, `.wgpu`, `.passEncoder`, `setReleaseSourceAfterUpload`, `initFromGpuDevice`;
 *  - an export, or a member read, called or assigned by name, that `playcanvas.d.ts` tags `@ignore` or `@private` (or
 *    declares `private`). The member check is by name, not by type: a name tagged on one class and public on the
 *    class this package actually calls it on is listed in `EXEMPT` with that receiver, checked by hand.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as shim from '../src/pcShim.ts';
import { SHIM_CALLS, layerForwardDrawCalls, limitWebglMipLevels, loseWebglContext, releaseTextureSources, trackedGpuBytes, webgpuDeviceOf } from '../src/pcShim.ts';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const DTS = fileURLToPath(new URL('../../../../node_modules/playcanvas/build/playcanvas.d.ts', import.meta.url));
const FORBIDDEN = ['.impl', '.wgpu', 'setReleaseSourceAfterUpload', 'initFromGpuDevice', '.passEncoder'];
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
    expect(offences("const n = layer['_forwardDrawCalls'];")).toHaveLength(1);
    expect(offences('const n = device?.["_vram"].totalUsed;')).toHaveLength(1);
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

  it('every shim call is listed with a reason and a risk', () => {
    for (const c of SHIM_CALLS) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.why.length).toBeGreaterThan(10);
      expect(c.risk.length).toBeGreaterThan(10);
    }
    expect(new Set(SHIM_CALLS.map((c) => c.name)).size).toBe(SHIM_CALLS.length);
  });

  it('every function pcShim.ts exports is a listed shim call, and every listed call exists', () => {
    const exported = Object.entries(shim).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
    expect(exported).toEqual(SHIM_CALLS.map((c) => c.name).sort());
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
