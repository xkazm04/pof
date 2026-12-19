import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAKE_KTX_VERSION } from './fakeKtx.ts';
import type { SourceMesh } from './glb.ts';
import type { KtxTool } from './ktxTool.ts';

export interface BuildGlbOptions {
  /** Translation put on every mesh node. */
  translate?: [number, number, number];
  /** Scale put on every mesh node (a negative component mirrors). */
  scale?: [number, number, number];
  /** Index accessor component type (default `u32`). */
  indexType?: 'u8' | 'u16' | 'u32';
  /** Colour accessor layout (default `u16vec3`, normalised); the alpha of `colors` is dropped for `u16vec3`. */
  colorType?: 'u16vec3' | 'u16vec4' | 'f32vec4';
  /** Wrap every mesh node under a parent node with this name (the mesh name becomes `parent/name`). */
  parent?: string;
  /** Byte stride of the POSITION buffer view (at least 12, multiple of 4). */
  positionByteStride?: number;
  /** Receives the glTF JSON before it is written, to add or override anything (extensions, modes, ...). */
  json?: (json: Record<string, any>) => void; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const CT = { u8: 5121, u16: 5123, u32: 5125 } as const;

/** Writes a valid GLB 2.0 (JSON chunk plus one BIN chunk) in memory. For tests. */
export function buildGlb(meshes: SourceMesh[], o: BuildGlbOptions = {}): Uint8Array {
  const chunks: Uint8Array[] = [];
  let binLen = 0;
  const bufferViews: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const accessors: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const addView = (bytes: Uint8Array, extra: Record<string, unknown> = {}): number => {
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    chunks.push(bytes, new Uint8Array(pad));
    bufferViews.push({ buffer: 0, byteOffset: binLen, byteLength: bytes.byteLength, ...extra });
    binLen += bytes.byteLength + pad;
    return bufferViews.length - 1;
  };
  const addAccessor = (view: number, componentType: number, count: number, type: string, extra: Record<string, unknown> = {}): number => {
    accessors.push({ bufferView: view, componentType, count, type, ...extra });
    return accessors.length - 1;
  };
  const f32 = (a: ArrayLike<number>): Uint8Array => new Uint8Array(new Float32Array(a).buffer);

  const materials: { name: string }[] = [];
  const nodes: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const glMeshes: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const roots: number[] = [];

  for (const mesh of meshes) {
    const prims: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    for (const p of mesh.primitives) {
      const n = p.positions.length / 3;
      const attributes: Record<string, number> = {};
      const minmax = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (let i = 0; i < n; i++)
        for (let c = 0; c < 3; c++) {
          minmax.min[c] = Math.min(minmax.min[c], p.positions[i * 3 + c]);
          minmax.max[c] = Math.max(minmax.max[c], p.positions[i * 3 + c]);
        }
      const stride = o.positionByteStride;
      if (stride !== undefined && stride > 12) {
        const raw = new Uint8Array(stride * n);
        const dv = new DataView(raw.buffer);
        for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) dv.setFloat32(i * stride + c * 4, p.positions[i * 3 + c], true);
        attributes.POSITION = addAccessor(addView(raw, { byteStride: stride }), 5126, n, 'VEC3', n > 0 ? minmax : {});
      } else {
        attributes.POSITION = addAccessor(addView(f32(p.positions)), 5126, n, 'VEC3', n > 0 ? minmax : {});
      }
      if (p.normals) attributes.NORMAL = addAccessor(addView(f32(p.normals)), 5126, n, 'VEC3');
      if (p.uvs) attributes.TEXCOORD_0 = addAccessor(addView(f32(p.uvs)), 5126, n, 'VEC2');
      if (p.colors) {
        const kind = o.colorType ?? 'u16vec3';
        if (kind === 'f32vec4') attributes.COLOR_0 = addAccessor(addView(f32(p.colors)), 5126, n, 'VEC4');
        else {
          const comps = kind === 'u16vec3' ? 3 : 4;
          const u = new Uint16Array(n * comps);
          for (let i = 0; i < n; i++) for (let c = 0; c < comps; c++) u[i * comps + c] = Math.round(p.colors[i * 4 + c] * 65535);
          attributes.COLOR_0 = addAccessor(addView(new Uint8Array(u.buffer)), 5123, n, comps === 3 ? 'VEC3' : 'VEC4', { normalized: true });
        }
      }
      const it = o.indexType ?? 'u32';
      const idxArr = it === 'u8' ? Uint8Array.from(p.indices) : it === 'u16' ? Uint16Array.from(p.indices) : Uint32Array.from(p.indices);
      const prim: Record<string, unknown> = {
        attributes,
        indices: addAccessor(addView(new Uint8Array(idxArr.buffer)), CT[it], p.indices.length, 'SCALAR'),
        mode: 4,
      };
      if (p.slot !== 'default') {
        let mi = materials.findIndex((m) => m.name === p.slot);
        if (mi < 0) mi = materials.push({ name: p.slot }) - 1;
        prim.material = mi;
      }
      prims.push(prim);
    }
    glMeshes.push({ name: mesh.name, primitives: prims });
    const node: Record<string, unknown> = { mesh: glMeshes.length - 1 };
    node.name = mesh.name;
    if (o.translate) node.translation = o.translate;
    if (o.scale) node.scale = o.scale;
    nodes.push(node);
    roots.push(nodes.length - 1);
  }
  let sceneNodes = roots;
  if (o.parent !== undefined) {
    nodes.push({ name: o.parent, children: roots });
    sceneNodes = [nodes.length - 1];
  }

  const json: Record<string, any> = { // eslint-disable-line @typescript-eslint/no-explicit-any
    asset: { version: '2.0', generator: 'engine-cook/testing' },
    scene: 0,
    scenes: [{ nodes: sceneNodes }],
    nodes,
    meshes: glMeshes,
    buffers: [{ byteLength: binLen }],
    bufferViews,
    accessors,
  };
  if (materials.length > 0) json.materials = materials;
  o.json?.(json);

  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonLen = jsonBytes.byteLength + jsonPad;
  const total = 12 + 8 + jsonLen + 8 + binLen;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  out.fill(0x20, 20 + jsonBytes.byteLength, 20 + jsonLen);
  let p = 20 + jsonLen;
  dv.setUint32(p, binLen, true);
  dv.setUint32(p + 4, 0x004e4942, true);
  p += 8;
  for (const c of chunks) {
    out.set(c, p);
    p += c.byteLength;
  }
  return out;
}

export interface FakeKtxToolOptions {
  /** Every run exits 1 without writing the output. */
  fail?: boolean;
  /** Every run writes a file that is not a KTX2 container. */
  corrupt?: boolean;
  /** Every run sleeps this long first. */
  delayMs?: number;
}

/**
 * The stand-in for ktx (src/fakeKtx.ts, run by this Node) as a KtxTool. Each `create` run appends one line,
 * `<start ms> <end ms> <exit code>` (wall clock), to `<dir>/spawns.log`: count the lines to count runs, compare
 * the intervals to check overlap. The sha256 is the stand-in source's, so editing the encoder misses the cache.
 */
export async function writeFakeKtxTool(dir: string, o: FakeKtxToolOptions = {}): Promise<KtxTool> {
  await mkdir(dir, { recursive: true });
  const script = fileURLToPath(new URL('./fakeKtx.ts', import.meta.url));
  const flags = ['--pof-spawn-log', join(dir, 'spawns.log')];
  if (o.fail) flags.push('--pof-fail');
  if (o.corrupt) flags.push('--pof-corrupt');
  if (o.delayMs !== undefined) flags.push('--pof-delay-ms', String(o.delayMs));
  const sha256 = createHash('sha256').update(await readFile(script)).digest('hex');
  return { version: FAKE_KTX_VERSION, sha256, path: process.execPath, launchArgs: [script, ...flags] };
}
