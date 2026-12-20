/** Boundary version 3 resource commands: the PRS3 codec, the size and decode rules, and every rule of commandViolation. */
import { describe, expect, it } from 'vitest';
import {
  LAYOUT_STRIDE, RESOURCES_MAGIC, TEXTURE_ROLES, commandViolation, decodeResources, encodeResources, flatMaterial, levelBytes, materialReady,
  pms1Mesh, positionsOf, type CommandLimits, type MeshCommand, type ResourceBatch, type ResourceCommand, type TextureCommand,
} from '../src/index.ts';

/** A terrain mesh: f32 x, y, z, u, v per vertex, one LOD of 32-bit indices in two parts. */
function terrainMesh(id: number): MeshCommand {
  const f = new Float32Array([0, 1, 0, 0, 0, 2, 1.5, 0, 1, 0, 2, 1, 2, 1, 1, 0, 0.25, 2, 0, 1]);
  return {
    op: 'createMesh', id, layout: 'terrain', vertices: new Uint8Array(f.buffer),
    decode: { positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [0, 0], uvScale: [1, 1] },
    lods: [{ indices: Uint32Array.of(0, 1, 2, 0, 2, 3), parts: Uint32Array.of(0, 3, 3, 3) }],
  };
}

/** A 16 x 16 rgba8 texture with all five levels, each filled with its level number. */
function fiveLevels(id: number): TextureCommand {
  const levels = [0, 1, 2, 3, 4].map((l) => new Uint8Array(levelBytes('rgba8', 16, 16, l)).fill(l + 1));
  return { op: 'createTexture', id, target: 'rgba8', srgb: true, width: 16, height: 16, levels };
}

const sample = (): ResourceBatch => ({
  seq: 3,
  commands: [
    pms1Mesh(7, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [{ indices: [0, 1, 2, 0, 2, 3] }, { indices: [0, 1, 2] }]),
    terrainMesh(8),
    fiveLevels(5),
    {
      op: 'createMaterial', id: 9, baseColor: [10, 20, 30, 255], textures: [5, 0, 6, 0, 7], uv: [2, 3, 0.25, -0.5],
      wrap: 'clamp', vertexColor: 'tint', normalSpace: 'world', kind: 'water', family: 'stone', coverage: 'masked', alphaCutoff: 0.5,
    },
    { op: 'release', kind: 'mesh', id: 7 },
    { op: 'release', kind: 'material', id: 9 },
    { op: 'release', kind: 'texture', id: 5 },
  ],
});

const roundTrip = (b: ResourceBatch) => {
  const r = decodeResources(encodeResources(b));
  if (!r.ok) throw new Error(`decode failed: ${r.reason}`);
  return r.value;
};

describe('PRS3 resource codec', () => {
  it('round-trips a u16 mesh with two LODs, a u32 terrain mesh, a five-level texture, a material and every release kind', () => {
    const b = sample();
    const v = roundTrip(b);
    expect(v.seq).toBe(3);
    expect(v.commands).toHaveLength(7);
    const [m16, m32, tex] = v.commands as [MeshCommand, MeshCommand, TextureCommand];
    const src16 = b.commands[0] as MeshCommand;
    expect(m16).toMatchObject({ op: 'createMesh', id: 7, layout: 'pms1', decode: src16.decode });
    expect(Array.from(m16.vertices)).toEqual(Array.from(src16.vertices));
    expect(m16.lods.map((l) => [l.indices.constructor.name, Array.from(l.indices), Array.from(l.parts)])).toEqual([
      ['Uint16Array', [0, 1, 2, 0, 2, 3], [0, 6]],
      ['Uint16Array', [0, 1, 2], [0, 3]],
    ]);
    expect(m32.layout).toBe('terrain');
    expect(m32.lods[0].indices).toBeInstanceOf(Uint32Array);
    expect(Array.from(m32.lods[0].parts)).toEqual([0, 3, 3, 3]);
    expect(Array.from(positionsOf(m32))).toEqual(Array.from(positionsOf(b.commands[1] as MeshCommand)));
    expect(tex).toMatchObject({ op: 'createTexture', id: 5, target: 'rgba8', srgb: true, width: 16, height: 16 });
    expect(tex.levels.map((l) => [l.length, l[0]])).toEqual([[1024, 1], [256, 2], [64, 3], [16, 4], [4, 5]]);
    expect(v.commands.slice(3)).toEqual(b.commands.slice(3));
  });

  it('decodes a mesh and its levels as views into the buffer, not copies', () => {
    const buf = encodeResources(sample());
    const r = decodeResources(buf);
    expect(r.ok && (r.value.commands[0] as MeshCommand).vertices.buffer).toBe(buf);
    expect(r.ok && (r.value.commands[2] as TextureCommand).levels[0].buffer).toBe(buf);
  });

  it('writes the PRS3 magic little-endian; an empty batch is the 12-byte header', () => {
    const bytes = new Uint8Array(encodeResources({ seq: 1, commands: [] }));
    expect(bytes.length).toBe(12);
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x52, 0x53, 0x33]);
    expect(RESOURCES_MAGIC).toBe(0x33535250);
  });

  it('keeps every section 4-byte aligned: a u16 LOD of 3 indices is padded to 8 bytes', () => {
    const one = pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }]);
    // header 12; op, id 8; layout, vertex bytes, index width, LOD count 16; decode 40; vertices 72;
    // LOD: index count, part count 8, parts 8, indices 6 padded to 8.
    expect(encodeResources({ seq: 1, commands: [one] }).byteLength).toBe(12 + 8 + 16 + 40 + 72 + 8 + 8 + 8);
  });

  it('refuses a bad magic, a truncated buffer at every length, trailing bytes and an unknown op', () => {
    const buf = encodeResources(sample());
    const bad = buf.slice(0);
    new DataView(bad).setUint32(0, 0, true);
    expect(decodeResources(bad)).toEqual({ ok: false, reason: 'bad-magic' });
    for (let n = 0; n < buf.byteLength; n++) expect(decodeResources(buf.slice(0, n)).ok).toBe(false);
    expect(decodeResources(buf.slice(0, 5))).toEqual({ ok: false, reason: 'truncated' });
    const longer = new Uint8Array(buf.byteLength + 4);
    longer.set(new Uint8Array(buf));
    expect(decodeResources(longer.buffer)).toEqual({ ok: false, reason: 'bad-length' });
    const op = encodeResources({ seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 1 }] });
    new DataView(op).setUint32(12, 99, true);
    expect(decodeResources(op)).toEqual({ ok: false, reason: 'bad-op' });
  });

  it('refuses every unknown value with its own reason', () => {
    const one = (c: ResourceCommand) => encodeResources({ seq: 1, commands: [c] });
    const poke = (buf: ArrayBuffer, at: number, v: number, size: 1 | 4 = 4) => {
      const dv = new DataView(buf);
      if (size === 4) dv.setUint32(at, v, true);
      else dv.setUint8(at, v);
      return decodeResources(buf);
    };
    const C = 12 + 8; // the first command's fields
    expect(poke(one({ op: 'release', kind: 'mesh', id: 1 }), C, 4)).toEqual({ ok: false, reason: 'bad-kind' });
    const mesh = pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }]);
    // Code 3 is skin1 (skinning.test.ts); 4 is the first code no layout has.
    expect(poke(one(mesh), C, 4)).toEqual({ ok: false, reason: 'bad-layout' });
    expect(poke(one(mesh), C, 0)).toEqual({ ok: false, reason: 'bad-layout' });
    expect(poke(one(mesh), C + 8, 8)).toEqual({ ok: false, reason: 'bad-index-width' });
    const tex = fiveLevels(2);
    expect(poke(one(tex), C, 5)).toEqual({ ok: false, reason: 'bad-target' });
    expect(poke(one(tex), C + 4, 2)).toEqual({ ok: false, reason: 'bad-enum' });
    const mat = flatMaterial(3, [1, 2, 3, 4]);
    const enums = C + 4 + 20 + 16; // after baseColor, five texture ids and four uv floats
    expect(poke(one(mat), enums, 2, 1)).toEqual({ ok: false, reason: 'bad-enum' }); // wrap
    expect(poke(one(mat), enums + 1, 2, 1)).toEqual({ ok: false, reason: 'bad-enum' }); // vertexColor
    expect(poke(one(mat), enums + 2, 3, 1)).toEqual({ ok: false, reason: 'bad-enum' }); // normalSpace
    expect(poke(one(mat), enums + 3, 1, 1)).toEqual({ ok: false, reason: 'bad-reserved' });
  });

  it('refuses a non-zero padding byte in every padded section as bad-reserved, so a batch has one encoding', () => {
    const last = (buf: ArrayBuffer, at = buf.byteLength - 1) => {
      expect(decodeResources(buf).ok).toBe(true); // all-zero padding decodes
      new Uint8Array(buf)[at] = 0xab;
      return decodeResources(buf);
    };
    // Index padding: a u16 LOD of 3 indices ends in 2 padding bytes, the last bytes of the batch.
    expect(last(encodeResources({ seq: 1, commands: [pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }])] })))
      .toEqual({ ok: false, reason: 'bad-reserved' });
    // Vertex padding: 70 vertex bytes (a broken rule the encoding carries) pad to 72, right after the 40 decode bytes.
    const odd = { ...terrainMesh(2), vertices: new Uint8Array(70) };
    expect(last(encodeResources({ seq: 1, commands: [odd] }), 12 + 8 + 16 + 40 + 71)).toEqual({ ok: false, reason: 'bad-reserved' });
    // Level padding: a 3-byte level (carried; the kernel refuses its size) pads to 4, the last byte of the batch.
    expect(last(encodeResources({ seq: 1, commands: [{ ...fiveLevels(3), levels: [new Uint8Array(3)] }] })))
      .toEqual({ ok: false, reason: 'bad-reserved' });
  });

  it('refuses counts that run past the buffer instead of reading out of range', () => {
    const mesh = encodeResources({ seq: 1, commands: [pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }])] });
    new DataView(mesh).setUint32(12 + 8 + 4, 0xffffff00, true); // vertex bytes
    expect(decodeResources(mesh)).toEqual({ ok: false, reason: 'truncated' });
    const tex = encodeResources({ seq: 1, commands: [fiveLevels(1)] });
    new DataView(tex).setUint32(12 + 8 + 16, 0xffffffff, true); // level count
    expect(decodeResources(tex)).toEqual({ ok: false, reason: 'truncated' });
  });

  it('throws on what the encoding cannot carry, naming the command, and carries what the kernel must refuse itself', () => {
    for (const bad of [256, -1, 1.5, Number.NaN]) {
      const b: ResourceBatch = { seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 1 }, flatMaterial(2, [0, bad, 0, 255])] };
      expect(() => encodeResources(b)).toThrow(new RangeError('command 1: baseColor must be four integers in 0..255'));
    }
    const mixed = pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }, { indices: [0, 1, 2] }]);
    mixed.lods[1] = { indices: Uint32Array.of(0, 1, 2), parts: Uint32Array.of(0, 3) };
    expect(() => encodeResources({ seq: 1, commands: [mixed] })).toThrow(/command 0: every LOD must have the same index width/);
    const wrap = { ...flatMaterial(1, [0, 0, 0, 255]), wrap: 'mirror' } as unknown as ResourceCommand;
    expect(() => encodeResources({ seq: 1, commands: [wrap] })).toThrow(/command 0: wrap/);
    // Broken rules the encoding can carry: an index past the vertex count, a NaN uv, a level of the wrong size.
    const pastEnd = pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 7] }]);
    const nanUv = { ...flatMaterial(2, [0, 0, 0, 255]), uv: [Number.NaN, 1, 0, 0] as [number, number, number, number] };
    const short = { ...fiveLevels(3), levels: [new Uint8Array(3)] };
    const r = decodeResources(encodeResources({ seq: 1, commands: [pastEnd, nanUv, short] }));
    expect(r.ok).toBe(true);
  });
});

describe('levelBytes and positionsOf', () => {
  it('counts 16 bytes per 4 x 4 block on a block target and 4 per texel on rgba8, level sides halving to 1', () => {
    for (const t of ['bc7', 'astc4x4', 'etc2'] as const) {
      expect([0, 1, 2, 3, 4, 5].map((l) => levelBytes(t, 32, 8, l))).toEqual([256, 64, 32, 16, 16, 16]);
    }
    expect([0, 1, 2, 3].map((l) => levelBytes('rgba8', 8, 2, l))).toEqual([64, 16, 8, 4]);
    expect(levelBytes('rgba8', 1, 1, 0)).toBe(4);
  });

  it('treats sides as u32: a side of 2^31 or more is not wrapped negative and hidden as 1', () => {
    expect(levelBytes('rgba8', 2 ** 31, 1, 0)).toBe(2 ** 33);
    expect(levelBytes('rgba8', 2 ** 32 - 1, 1, 1)).toBe(Math.floor((2 ** 32 - 1) / 2) * 4);
    expect(levelBytes('bc7', 2 ** 31, 4, 0)).toBe((2 ** 31 / 4) * 16);
    const huge: TextureCommand = { op: 'createTexture', id: 1, target: 'rgba8', srgb: false, width: 3e9, height: 1, levels: [new Uint8Array(4)] };
    expect(commandViolation(huge, 0)).toBe('command 0: level 0 is 4 bytes, levelBytes says 12000000000');
  });

  it('decodes pms1 positions with the mesh decode and terrain positions as stored', () => {
    const quad = pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]);
    expect(quad.vertices.length).toBe(4 * LAYOUT_STRIDE.pms1);
    expect(Array.from(positionsOf(quad))).toEqual([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
    // position = positionOffset + (q / 65535) * positionScale, with q the stored u16
    const v = new Uint8Array(24);
    new DataView(v.buffer).setUint16(0, 65535, true);
    new DataView(v.buffer).setUint16(2, 0, true);
    new DataView(v.buffer).setUint16(4, 32768, true);
    const m: MeshCommand = {
      op: 'createMesh', id: 2, layout: 'pms1', vertices: v,
      decode: { positionOffset: [10, 20, -4], positionScale: [2, 3, 8], uvOffset: [0, 0], uvScale: [1, 1] },
      lods: [{ indices: Uint16Array.of(), parts: Uint32Array.of(0, 0) }],
    };
    expect(Array.from(positionsOf(m))).toEqual([12, 20, Math.fround(-4 + (32768 / 65535) * 8)]);
    expect(Array.from(positionsOf(terrainMesh(3)))).toEqual([0, 1, 0, 2, 1.5, 0, 2, 1, 2, 0, 0.25, 2]);
  });
});

describe('commandViolation, one rule at a time', () => {
  const tri = () => pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }]);
  const broken = (c: ResourceCommand, limits?: CommandLimits) => commandViolation(c, 4, limits);

  it('accepts valid commands of every kind, and a release', () => {
    expect(broken(tri())).toBeUndefined();
    expect(broken(terrainMesh(2))).toBeUndefined();
    expect(broken(fiveLevels(3), { maxTextureSize: 16 })).toBeUndefined();
    expect(broken(flatMaterial(4, [0, 0, 0, 255]))).toBeUndefined();
    expect(broken({ op: 'release', kind: 'texture', id: 9 })).toBeUndefined();
  });

  it('mesh: vertices a non-zero multiple of the layout stride', () => {
    expect(broken({ ...tri(), vertices: new Uint8Array(0) })).toBe('command 4: vertices must be a non-empty multiple of the pms1 stride 24');
    expect(broken({ ...tri(), vertices: new Uint8Array(70) })).toBe('command 4: vertices must be a non-empty multiple of the pms1 stride 24');
    expect(broken({ ...terrainMesh(1), vertices: new Uint8Array(24) })).toBe('command 4: vertices must be a non-empty multiple of the terrain stride 20');
    expect(broken({ ...tri(), layout: 'quad' as 'pms1' })).toBe('command 4: layout must be pms1, terrain or skin1');
  });

  it('mesh: at least one LOD and one part, every LOD the same index width and part count', () => {
    expect(broken({ ...tri(), lods: [] })).toBe('command 4: a mesh needs at least one LOD');
    expect(broken({ ...tri(), lods: [{ indices: Uint16Array.of(0, 1, 2), parts: Uint32Array.of() }] })).toBe('command 4: LOD 0 needs at least one part');
    expect(broken({ ...tri(), lods: [{ indices: Uint16Array.of(0, 1, 2), parts: Uint32Array.of(0, 3, 0) }] }))
      .toBe('command 4: LOD 0 parts must be first, count pairs');
    const widths = tri();
    widths.lods.push({ indices: Uint32Array.of(0, 1, 2), parts: Uint32Array.of(0, 3) });
    expect(broken(widths)).toBe('command 4: every LOD must have the same index width');
    const counts = tri();
    counts.lods.push({ indices: Uint16Array.of(0, 1, 2), parts: Uint32Array.of(0, 3, 0, 0) });
    expect(broken(counts)).toBe('command 4: LOD 1 has 2 parts, LOD 0 has 1');
  });

  it('mesh: every part inside its index buffer with a count that is a multiple of 3, every index below the vertex count', () => {
    expect(broken({ ...tri(), lods: [{ indices: Uint16Array.of(0, 1, 2), parts: Uint32Array.of(1, 3) }] }))
      .toBe('command 4: LOD 0 part 0 runs past its 3 indices');
    expect(broken({ ...tri(), lods: [{ indices: Uint16Array.of(0, 1, 2, 0), parts: Uint32Array.of(0, 4) }] }))
      .toBe('command 4: LOD 0 part 0 count 4 is not a multiple of 3');
    expect(broken({ ...tri(), lods: [{ indices: Uint16Array.of(0, 1, 3), parts: Uint32Array.of(0, 3) }] }))
      .toBe('command 4: LOD 0 index 3 at 2 is not below the vertex count 3');
    // An index outside every part still has to name a vertex; a part of no triangles is valid.
    expect(broken({ ...tri(), lods: [{ indices: Uint16Array.of(0, 1, 2, 9, 9, 9), parts: Uint32Array.of(0, 3) }] }))
      .toBe('command 4: LOD 0 index 9 at 3 is not below the vertex count 3');
    expect(broken({ ...tri(), lods: [{ indices: Uint16Array.of(), parts: Uint32Array.of(0, 0) }] })).toBeUndefined();
  });

  it('texture: sides at least 1, at least one level and no more than a full chain, each level exactly levelBytes', () => {
    expect(broken({ ...fiveLevels(1), width: 0 })).toBe('command 4: texture sides must be integers of at least 1');
    expect(broken({ ...fiveLevels(1), height: 1.5 })).toBe('command 4: texture sides must be integers of at least 1');
    expect(broken({ ...fiveLevels(1), levels: [] })).toBe('command 4: a texture needs at least one level');
    const six = fiveLevels(1);
    six.levels.push(new Uint8Array(4));
    expect(broken(six)).toBe('command 4: 6 levels is more than the full chain of 5');
    const short = fiveLevels(1);
    short.levels[2] = new Uint8Array(63);
    expect(broken(short)).toBe('command 4: level 2 is 63 bytes, levelBytes says 64');
    expect(broken({ ...fiveLevels(1), target: 'dxt1' as 'bc7' })).toBe('command 4: target must be one of bc7, astc4x4, etc2, rgba8');
  });

  it('texture: on a block target both sides multiples of 4; sides at most maxTextureSize only when the limit is given', () => {
    const block: TextureCommand = { op: 'createTexture', id: 1, target: 'bc7', srgb: false, width: 6, height: 8, levels: [new Uint8Array(levelBytes('bc7', 6, 8, 0))] };
    expect(broken(block)).toBe('command 4: on a block target both sides must be multiples of 4');
    expect(broken({ ...block, width: 8, levels: [new Uint8Array(levelBytes('bc7', 8, 8, 0))] })).toBeUndefined();
    expect(broken({ ...block, target: 'rgba8', levels: [new Uint8Array(levelBytes('rgba8', 6, 8, 0))] })).toBeUndefined();
    expect(broken(fiveLevels(1), { maxTextureSize: 8 })).toBe('command 4: texture sides must be at most maxTextureSize 8');
    expect(broken(fiveLevels(1))).toBeUndefined();
  });

  it('texture: a target outside the executor\'s textureTargets breaks a rule only when the list is given, after the enum check and before the size rules', () => {
    const bc7: TextureCommand = { op: 'createTexture', id: 1, target: 'bc7', srgb: false, width: 8, height: 8, levels: [new Uint8Array(levelBytes('bc7', 8, 8, 0))] };
    expect(broken(bc7)).toBeUndefined();
    expect(broken(bc7, { maxTextureSize: 16, textureTargets: ['bc7', 'rgba8'] })).toBeUndefined();
    expect(broken(bc7, { maxTextureSize: 16, textureTargets: ['rgba8'] })).toBe('command 4: texture target bc7 is not supported by this executor');
    // Two rules broken at once: an unknown target string wins over the list; the list wins over every size rule.
    expect(broken({ ...bc7, target: 'dxt1' as 'bc7' }, { maxTextureSize: 16, textureTargets: ['rgba8'] })).toBe('command 4: target must be one of bc7, astc4x4, etc2, rgba8');
    const badSides = { ...bc7, width: 6, levels: [new Uint8Array(3)] };
    expect(broken(badSides, { maxTextureSize: 4, textureTargets: ['bc7'] })).toBe('command 4: on a block target both sides must be multiples of 4');
    expect(broken(badSides, { maxTextureSize: 4, textureTargets: ['rgba8'] })).toBe('command 4: texture target bc7 is not supported by this executor');
    expect(broken({ ...bc7, width: 32, levels: [new Uint8Array(1)] }, { maxTextureSize: 16, textureTargets: ['astc4x4'] })).toBe('command 4: texture target bc7 is not supported by this executor');
  });

  it('material: factor bytes 0..255, five texture ids, finite uv numbers, known enums', () => {
    expect(broken(flatMaterial(1, [256, 0, 0, 255]))).toBe('command 4: baseColor must be four integers in 0..255');
    expect(broken({ ...flatMaterial(1, [0, 0, 0, 255]), textures: [0, 0, -1, 0, 0] }))
      .toBe('command 4: textures must be five texture ids (integers 0..4294967295, 0 for none)');
    // 1e39 and -3.5e38 are finite as doubles and overflow float32, which is what the boundary carries: refused like infinity.
    for (const bad of [Number.NaN, Infinity, -Infinity, 1e39, -3.5e38, Number.MAX_VALUE]) {
      expect(broken({ ...flatMaterial(1, [0, 0, 0, 255]), uv: [1, 1, bad, 0] })).toBe('command 4: uv must be four finite numbers');
    }
    // The largest float32 and a number that rounds to it are finite on the wire.
    for (const fine of [3.4028234663852886e38, -3.4028234663852886e38, 1e38, 1e-50]) {
      expect(broken({ ...flatMaterial(1, [0, 0, 0, 255]), uv: [1, 1, fine, 0] })).toBeUndefined();
    }
    expect(broken({ ...flatMaterial(1, [0, 0, 0, 255]), wrap: 'mirror' as 'clamp' })).toBe('command 4: wrap must be repeat or clamp');
    expect(broken({ ...flatMaterial(1, [0, 0, 0, 255]), vertexColor: 'add' as 'tint' })).toBe('command 4: vertexColor must be none or tint');
    expect(broken({ ...flatMaterial(1, [0, 0, 0, 255]), normalSpace: 'object' as 'none' })).toBe('command 4: normalSpace must be tangent, world or none');
    expect(TEXTURE_ROLES).toEqual(['baseColor', 'normal', 'orm', 'emissive', 'light']);
  });

  it('ids: every create and release id an integer in 1..4294967295, material texture ids in 0..4294967295', () => {
    const rule = 'command 4: id must be an integer in 1..4294967295';
    for (const id of [1.5, -1, 0, 2 ** 32, Number.NaN]) {
      expect(broken({ ...tri(), id })).toBe(rule);
      expect(broken({ ...fiveLevels(1), id })).toBe(rule);
      expect(broken(flatMaterial(id, [0, 0, 0, 255]))).toBe(rule);
      expect(broken({ op: 'release', kind: 'mesh', id })).toBe(rule);
    }
    expect(broken({ ...tri(), id: 2 ** 32 - 1 })).toBeUndefined();
    expect(broken({ op: 'release', kind: 'texture', id: 2 ** 32 - 1 })).toBeUndefined();
    for (const t of [1.5, -1, 2 ** 32]) {
      expect(broken({ ...flatMaterial(1, [0, 0, 0, 255]), textures: [0, t, 0, 0, 0] }))
        .toBe('command 4: textures must be five texture ids (integers 0..4294967295, 0 for none)');
    }
    expect(broken({ ...flatMaterial(1, [0, 0, 0, 255]), textures: [2 ** 32 - 1, 0, 0, 0, 0] })).toBeUndefined();
  });

  it('a command a JavaScript caller shaped wrongly breaks a rule as malformed: it answers, it never throws', () => {
    const raw = (c: unknown): string | undefined => commandViolation(c as ResourceCommand, 4);
    expect(raw(undefined)).toBe('command 4: malformed: not a command object');
    expect(raw(null)).toBe('command 4: malformed: not a command object');
    expect(raw('createMesh')).toBe('command 4: malformed: not a command object');
    expect(raw({ id: 1 })).toBe('command 4: malformed: op must be one of createMesh, createTexture, createMaterial, release');
    expect(raw({ op: 'destroyMesh', id: 1 })).toBe('command 4: malformed: op must be one of createMesh, createTexture, createMaterial, release');
    expect(raw({ op: 'release', kind: 'sampler', id: 1 })).toBe('command 4: malformed: release kind must be mesh, texture or material');
    expect(raw({ op: 'release', id: 1 })).toBe('command 4: malformed: release kind must be mesh, texture or material');
    // Fields of the wrong shape, which the rules read: each threw a TypeError out of commandViolation before.
    const { decode: _decode, ...noDecode } = tri();
    expect(raw(noDecode)).toMatch(/^command 4: malformed: /);
    expect(raw({ ...tri(), lods: undefined })).toMatch(/^command 4: malformed: /);
    expect(raw({ ...tri(), vertices: undefined })).toMatch(/^command 4: malformed: /);
    expect(raw({ ...tri(), lods: [{ indices: undefined, parts: undefined }] })).toMatch(/^command 4: malformed: /);
    expect(raw({ op: 'createTexture', id: 1, target: 'rgba8', srgb: false, width: 4, height: 4 })).toMatch(/^command 4: malformed: /);
    expect(raw({ op: 'createTexture', id: 1, target: 'rgba8', srgb: false, width: 4, height: 4, levels: [undefined] })).toMatch(/^command 4: malformed: /);
    // The id rule still comes first for a command of a known op, and a well-shaped command is still valid.
    expect(raw({ op: 'release', kind: 'mesh', id: 0 })).toBe('command 4: id must be an integer in 1..4294967295');
    expect(raw({ op: 'release', kind: 'mesh', id: 7 })).toBeUndefined();
    expect(raw(tri())).toBeUndefined();
  });

  it('mesh: the ten numbers of a pms1 decode are finite; a terrain decode is ignored', () => {
    // Finite as float32, the width the boundary carries: a decode number that overflows it would reach a kernel as infinity.
    for (const bad of [1e39, -1e39]) {
      const m = tri();
      m.decode = { ...m.decode, positionScale: [1, bad, 1] };
      expect(broken(m)).toBe('command 4: decode must be ten finite numbers on pms1');
    }
    const edge = tri();
    edge.decode = { ...edge.decode, positionOffset: [3.4028234663852886e38, -1e38, 0] };
    expect(broken(edge)).toBeUndefined();
    for (const bad of [Number.NaN, Infinity, -Infinity]) {
      const m = tri();
      m.decode = { ...m.decode, uvScale: [1, bad] };
      expect(broken(m)).toBe('command 4: decode must be ten finite numbers on pms1');
      const p = tri();
      p.decode = { ...p.decode, positionOffset: [bad, 0, 0] };
      expect(broken(p)).toBe('command 4: decode must be ten finite numbers on pms1');
      const t = terrainMesh(2);
      t.decode = { ...t.decode, positionScale: [bad, 1, 1] };
      expect(broken(t)).toBeUndefined();
    }
  });

  it('texture: the rules are checked in the order the contract lists them (sides, levels, block, max size, level bytes)', () => {
    // Each texture breaks two rules; the earlier one in the contract's order is the answer.
    const block: TextureCommand = { op: 'createTexture', id: 1, target: 'bc7', srgb: false, width: 6, height: 8, levels: [new Uint8Array(1)] };
    expect(broken(block, { maxTextureSize: 4 })).toBe('command 4: on a block target both sides must be multiples of 4');
    const big = { ...fiveLevels(1), levels: [new Uint8Array(1)] };
    expect(broken(big, { maxTextureSize: 8 })).toBe('command 4: texture sides must be at most maxTextureSize 8');
    const seven = { ...fiveLevels(1), width: 0, levels: [] };
    expect(broken(seven)).toBe('command 4: texture sides must be integers of at least 1');
    const chain = fiveLevels(1);
    chain.levels.push(new Uint8Array(1));
    expect(broken({ ...chain, target: 'bc7', width: 18 }, { maxTextureSize: 4 })).toBe('command 4: 6 levels is more than the full chain of 5');
  });
});

describe('encodeResources and what it cannot carry', () => {
  it('checks a material\'s enumerations itself: a NaN uv with a bad wrap throws, it is not written as 0xFF', () => {
    const nanWrap = { ...flatMaterial(1, [0, 0, 0, 255]), uv: [Number.NaN, 1, 0, 0], wrap: 'mirror' } as unknown as ResourceCommand;
    expect(() => encodeResources({ seq: 1, commands: [nanWrap] })).toThrow(new RangeError('command 0: wrap must be repeat or clamp'));
    const nanTint = { ...flatMaterial(1, [0, 0, 0, 255]), uv: [1, Infinity, 0, 0], vertexColor: 'add' } as unknown as ResourceCommand;
    expect(() => encodeResources({ seq: 1, commands: [nanTint] })).toThrow(new RangeError('command 0: vertexColor must be none or tint'));
    const nanSpace = { ...flatMaterial(1, [0, 0, 0, 255]), uv: [1, 1, Number.NaN, 0], normalSpace: 'object' } as unknown as ResourceCommand;
    expect(() => encodeResources({ seq: 1, commands: [nanSpace] })).toThrow(new RangeError('command 0: normalSpace must be tangent, world or none'));
  });

  it('throws for an id it cannot carry and carries id 0, which the rules refuse', () => {
    for (const id of [1.5, -1, 2 ** 32, Number.NaN]) {
      for (const c of [pms1Mesh(id, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }]), fiveLevels(id), flatMaterial(id, [0, 0, 0, 255])] as ResourceCommand[]) {
        expect(() => encodeResources({ seq: 1, commands: [flatMaterial(9, [0, 0, 0, 255]), c] })).toThrow(new RangeError('command 1: id must be an integer in 0..4294967295'));
      }
      expect(() => encodeResources({ seq: 1, commands: [{ op: 'release', kind: 'mesh', id }] })).toThrow(new RangeError('command 0: id must be an integer in 0..4294967295'));
    }
    const zero = decodeResources(encodeResources({ seq: 1, commands: [flatMaterial(0, [0, 0, 0, 255])] }));
    expect(zero.ok && zero.value.commands[0].id).toBe(0);
    expect(commandViolation(flatMaterial(0, [0, 0, 0, 255]), 0)).toBe('command 0: id must be an integer in 1..4294967295');
    const tex = { ...flatMaterial(1, [0, 0, 0, 255]), textures: [0, 0, 2 ** 32, 0, 0] } as ResourceCommand;
    expect(() => encodeResources({ seq: 1, commands: [tex] })).toThrow(/command 0: textures must be five texture ids/);
  });
});

describe('materialReady', () => {
  it('is true when every non-zero texture id is held, so a material without textures is always ready', () => {
    const held = new Set([3, 7]);
    expect(materialReady([0, 0, 0, 0, 0], held)).toBe(true);
    expect(materialReady([3, 0, 7, 0, 0], held)).toBe(true);
    expect(materialReady([3, 0, 8, 0, 0], held)).toBe(false);
    expect(materialReady([0, 0, 0, 0, 3], new Map([[3, 'gpu texture']]))).toBe(true);
    expect(materialReady([0, 0, 0, 0, 3], new Set<number>())).toBe(false);
  });
});
