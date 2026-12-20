/**
 * What boundary version 3 adds to a material: kind, family, coverage and the alpha cutoff, in the PRS3 codec and in
 * `commandViolation` (the plan's Review Focus 3: coverage that disagrees with its texture). Each rule has a command
 * that breaks it alone.
 */
import { describe, expect, it } from 'vitest';
import { MATERIAL_FAMILIES, MATERIAL_KINDS, WATER_DEPTH_RANGE_METRES } from '@pof-std/contracts';
import {
  COVERAGES, MATERIAL_FAMILY_CODES, MATERIAL_KIND_CODES, WATER_DEPTH_RANGE, MATERIAL_RULES, commandViolation, createResourceLedger, decodeResources, encodeResources, flatMaterial, levelBytes, maskedMaterial, uvsOf, normalsOf, pms1Mesh,
  type MaterialCommand, type MeshCommand, type ResourceBatch, type ResourceCommand, type TextureCommand,
} from '../src/index.ts';

const one = (c: ResourceCommand): ArrayBuffer => encodeResources({ seq: 1, commands: [c] });
const back = (c: ResourceCommand): ResourceCommand => {
  const r = decodeResources(one(c));
  if (!r.ok) throw new Error(`decode failed: ${r.reason}`);
  return r.value.commands[0];
};
const broken = (c: ResourceCommand) => commandViolation(c, 2);
/** The first command's fields start after the 12-byte header and the op and id words. */
const C = 12 + 8;
/** A material: 4 colour bytes, 5 texture ids, 4 uv floats, then wrap, vertexColor, normalSpace, reserved; then kind, family, coverage, reserved; then the cutoff. */
const KIND_AT = C + 4 + 20 + 16 + 4;
const CUTOFF_AT = KIND_AT + 4;

describe('PRS3: a material\'s kind, family, coverage and cutoff', () => {
  it('the boundary spells its own kind and family codes out, equal to the contracts\' lists in their order', () => {
    // The boundary owns its wire codes and imports no contracts value (the decode worker loads this package); this pins them.
    expect([...MATERIAL_KIND_CODES]).toEqual([...MATERIAL_KINDS]);
    // The water's depth range, restated by the boundary so no executor imports a contracts value at run time.
    expect(WATER_DEPTH_RANGE).toBe(WATER_DEPTH_RANGE_METRES);
    expect([...MATERIAL_FAMILY_CODES]).toEqual([...MATERIAL_FAMILIES]);
    expect([...MATERIAL_FAMILY_CODES]).toEqual(['ground', 'stone', 'timber', 'plaster', 'fabric', 'metal', 'vegetation', 'painted']);
    // The rule messages are written out; they name exactly the tables' values.
    expect(MATERIAL_RULES.kind).toBe(`kind must be ${MATERIAL_KINDS.join(' or ')}`);
    expect(MATERIAL_RULES.family).toBe(`family must be omitted or one of ${MATERIAL_FAMILIES.join(', ')}`);
    expect(MATERIAL_RULES.coverage).toBe(`coverage must be ${COVERAGES.join(' or ')}`);
  });

  it('a material is 52 bytes after its op and id; flatMaterial is standard, opaque, with no family and no cutoff', () => {
    const m = flatMaterial(3, [1, 2, 3, 4]);
    expect(m).toMatchObject({ kind: 'standard', coverage: 'opaque' });
    expect('family' in m).toBe(false);
    expect('alphaCutoff' in m).toBe(false);
    const buf = one(m);
    expect(buf.byteLength).toBe(C + 52);
    expect(Array.from(new Uint8Array(buf, KIND_AT, 8))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(back(m)).toEqual(m);
  });

  it('round-trips each kind, every family and no family, and a masked material with its cutoff', () => {
    for (const kind of ['standard', 'water'] as const) expect(back({ ...flatMaterial(1, [9, 9, 9, 255]), kind })).toMatchObject({ kind });
    MATERIAL_FAMILIES.forEach((family, i) => {
      const m: MaterialCommand = { ...flatMaterial(1, [9, 9, 9, 255]), family };
      expect(new DataView(one(m)).getUint8(KIND_AT + 1)).toBe(i + 1);
      expect(back(m)).toEqual(m);
    });
    const masked = maskedMaterial(7, [255, 255, 255, 255], 5, 0.375);
    expect(masked).toMatchObject({ coverage: 'masked', alphaCutoff: 0.375, textures: [5, 0, 0, 0, 0] });
    const dv = new DataView(one(masked));
    expect([dv.getUint8(KIND_AT), dv.getUint8(KIND_AT + 1), dv.getUint8(KIND_AT + 2), dv.getUint8(KIND_AT + 3)]).toEqual([0, 0, 1, 0]);
    expect(dv.getFloat32(CUTOFF_AT, true)).toBe(0.375);
    expect(back(masked)).toEqual(masked);
    const water = new DataView(one({ ...flatMaterial(1, [9, 9, 9, 255]), kind: 'water' }));
    expect(water.getUint8(KIND_AT)).toBe(1);
  });

  it('refuses every unknown code and non-zero reserved byte with its own reason', () => {
    const poke = (at: number, v: number): ReturnType<typeof decodeResources> => {
      const buf = one(maskedMaterial(7, [255, 255, 255, 255], 5, 0.5));
      new DataView(buf).setUint8(at, v);
      return decodeResources(buf);
    };
    expect(poke(KIND_AT, 2)).toEqual({ ok: false, reason: 'bad-enum' }); // kind
    expect(poke(KIND_AT + 1, MATERIAL_FAMILIES.length + 1)).toEqual({ ok: false, reason: 'bad-enum' }); // family
    expect(poke(KIND_AT + 1, MATERIAL_FAMILIES.length).ok).toBe(true); // the last family
    expect(poke(KIND_AT + 2, 2)).toEqual({ ok: false, reason: 'bad-enum' }); // coverage
    expect(poke(KIND_AT + 3, 1)).toEqual({ ok: false, reason: 'bad-reserved' });
  });

  it('refuses cutoff bits on an opaque material as bad-reserved: an opaque material has exactly one encoding', () => {
    const buf = one(flatMaterial(3, [1, 2, 3, 4]));
    new DataView(buf).setFloat32(CUTOFF_AT, 0.5, true);
    expect(decodeResources(buf)).toEqual({ ok: false, reason: 'bad-reserved' });
    const negativeZero = one(flatMaterial(3, [1, 2, 3, 4]));
    new DataView(negativeZero).setFloat32(CUTOFF_AT, -0, true);
    expect(decodeResources(negativeZero)).toEqual({ ok: false, reason: 'bad-reserved' });
  });

  it('refuses a version 2 batch, naming nothing it could misread: the magic differs', () => {
    const buf = one(flatMaterial(3, [1, 2, 3, 4]));
    new DataView(buf).setUint32(0, 0x32535250, true); // 'PRS2'
    expect(decodeResources(buf)).toEqual({ ok: false, reason: 'bad-version', detail: 'this buffer is PRS2 (boundary version 2); this decoder reads PRS3 (boundary version 3)' });
  });

  it('is refused at every truncated length', () => {
    const buf = one(maskedMaterial(7, [255, 255, 255, 255], 5, 0.5));
    for (let n = 0; n < buf.byteLength; n++) expect(decodeResources(buf.slice(0, n)).ok, `cut at ${n}`).toBe(false);
  });

  it('throws on what the encoding cannot carry, naming the command: an unknown kind, family or coverage, a cutoff on an opaque material, none on a masked one', () => {
    const base = flatMaterial(1, [0, 0, 0, 255]);
    const batch = (m: unknown): ResourceBatch => ({ seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 1 }, m as ResourceCommand] });
    expect(() => encodeResources(batch({ ...base, kind: 'lava' }))).toThrow(new RangeError('command 1: kind must be standard or water'));
    expect(() => encodeResources(batch({ ...base, family: 'glass' }))).toThrow(/^command 1: family must be omitted or one of ground, stone, /);
    expect(() => encodeResources(batch({ ...base, coverage: 'blend' }))).toThrow(new RangeError('command 1: coverage must be opaque or masked'));
    expect(() => encodeResources(batch({ ...base, alphaCutoff: 0.5 }))).toThrow(new RangeError('command 1: an opaque material takes no alphaCutoff'));
    expect(() => encodeResources(batch({ ...base, coverage: 'masked' }))).toThrow(new RangeError('command 1: a masked material needs alphaCutoff, a number'));
    // Broken rules the encoding carries, so a decoder must refuse them itself: a cutoff outside 0..1, a masked material without a base colour.
    for (const alphaCutoff of [0, 1, -3, Number.NaN]) {
      const r = decodeResources(encodeResources(batch({ ...base, coverage: 'masked', alphaCutoff })));
      expect(r.ok && (r.value.commands[1] as MaterialCommand).coverage).toBe('masked');
    }
  });
});

describe('commandViolation: the material rules of version 3', () => {
  const base = (): MaterialCommand => flatMaterial(1, [0, 0, 0, 255]);

  it('accepts a standard and a water material, each family, and a masked material that names a base-colour texture', () => {
    expect(broken(base())).toBeUndefined();
    expect(broken({ ...base(), kind: 'water' })).toBeUndefined();
    for (const family of MATERIAL_FAMILIES) expect(broken({ ...base(), family })).toBeUndefined();
    expect(broken(maskedMaterial(1, [255, 255, 255, 255], 4, 0.5))).toBeUndefined();
  });

  it('kind, family and coverage are known values', () => {
    expect(broken({ ...base(), kind: 'lava' as 'water' })).toBe('command 2: kind must be standard or water');
    expect(broken({ ...base(), family: 'glass' as 'stone' })).toBe(`command 2: family must be omitted or one of ${MATERIAL_FAMILIES.join(', ')}`);
    expect(broken({ ...base(), coverage: 'blend' as 'masked' })).toBe('command 2: coverage must be opaque or masked');
    // A JavaScript caller may leave the new fields out: that breaks the rule, it is not read as a default.
    const { kind: _kind, ...noKind } = base();
    expect(broken(noKind as MaterialCommand)).toBe('command 2: kind must be standard or water');
    const { coverage: _coverage, ...noCoverage } = base();
    expect(broken(noCoverage as MaterialCommand)).toBe('command 2: coverage must be opaque or masked');
  });

  it('a water material is opaque: a masked one is refused, before its cutoff is read', () => {
    const masked = maskedMaterial(1, [255, 255, 255, 255], 4, 0.5);
    expect(broken({ ...masked, kind: 'water' })).toBe('command 2: a water material must be opaque');
    expect(broken({ ...masked, kind: 'water', alphaCutoff: 7 })).toBe('command 2: a water material must be opaque');
    expect(broken({ ...base(), kind: 'water', coverage: 'opaque' })).toBeUndefined();
    // The encoding carries it, so the rule is the decoder's caller's: commandViolation, as for a cutoff outside 0..1.
    expect(MATERIAL_RULES.waterOpaque).toBe('a water material must be opaque');
  });

  it('a masked material needs a cutoff above 0 and below 1, finite as float32', () => {
    const masked = maskedMaterial(1, [255, 255, 255, 255], 4, 0.5);
    for (const alphaCutoff of [0, 1, -0.1, 1.5, Number.NaN, Infinity, 1e39]) {
      expect(broken({ ...masked, alphaCutoff }), String(alphaCutoff)).toBe('command 2: a masked material needs alphaCutoff above 0 and below 1');
    }
    const { alphaCutoff: _cutoff, ...none } = masked;
    expect(broken(none as MaterialCommand)).toBe('command 2: a masked material needs alphaCutoff above 0 and below 1');
    for (const alphaCutoff of [0.001, 0.5, 0.999]) expect(broken({ ...masked, alphaCutoff })).toBeUndefined();
    // Judged as float32, the width the boundary carries: a cutoff that rounds onto a bound there is refused here too.
    for (const alphaCutoff of [1 - 1e-9, 1e-50]) {
      expect([Math.fround(alphaCutoff) === 1 || Math.fround(alphaCutoff) === 0, broken({ ...masked, alphaCutoff })]).toEqual([true, 'command 2: a masked material needs alphaCutoff above 0 and below 1']);
    }
  });

  it('a masked material names a base-colour texture: without one there is no alpha to cut', () => {
    const masked = maskedMaterial(1, [255, 255, 255, 255], 4, 0.5);
    expect(broken({ ...masked, textures: [0, 0, 0, 0, 0] })).toBe('command 2: a masked material must name a base-colour texture');
    // Another role's texture is not a base colour.
    expect(broken({ ...masked, textures: [0, 4, 0, 0, 0] })).toBe('command 2: a masked material must name a base-colour texture');
  });

  it('an opaque material takes no cutoff, whatever texture it names: it ignores alpha', () => {
    expect(broken({ ...base(), alphaCutoff: 0.5 })).toBe('command 2: an opaque material takes no alphaCutoff');
    expect(broken({ ...base(), textures: [4, 0, 0, 0, 0] })).toBeUndefined();
  });

  it('checks the new fields after the version 2 ones, in the order kind, family, coverage, cutoff, base colour', () => {
    const all = { ...base(), wrap: 'mirror', kind: 'lava', family: 'glass', coverage: 'masked', alphaCutoff: 7 } as unknown as MaterialCommand;
    const order: [RegExp, Partial<MaterialCommand>][] = [
      [/wrap must be/, { wrap: 'repeat' }], [/kind must be/, { kind: 'standard' }], [/family must be/, { family: 'stone' }],
      [/needs alphaCutoff above 0/, { alphaCutoff: 0.5 }], [/must name a base-colour texture/, { textures: [3, 0, 0, 0, 0] }],
    ];
    let m = all;
    for (const [want, fix] of order) {
      expect(broken(m)).toMatch(want);
      m = { ...m, ...fix };
    }
    expect(broken(m)).toBeUndefined();
  });

  it('in command order the first broken rule wins: a masked material without a texture before a release of an unknown id, and the two swapped', () => {
    const bad = { ...maskedMaterial(1, [255, 255, 255, 255], 4, 0.5), textures: [0, 0, 0, 0, 0] } as MaterialCommand;
    const release: ResourceCommand = { op: 'release', kind: 'mesh', id: 77 };
    const held = { mesh: [], material: [], texture: [] };
    expect(createResourceLedger().check({ seq: 1, commands: [bad, release] }, held)).toEqual({ ok: false, reason: 'failed', detail: 'command 0: a masked material must name a base-colour texture' });
    expect(createResourceLedger().check({ seq: 1, commands: [release, bad] }, held)).toMatchObject({ ok: false, reason: 'unknown-id' });
  });

  it('a masked material may name a texture that is not held, and one in any target: every target stores four channels', () => {
    const held = { mesh: [], material: [], texture: [] };
    expect(createResourceLedger().check({ seq: 1, commands: [maskedMaterial(1, [255, 255, 255, 255], 4, 0.5)] }, held).ok).toBe(true);
    for (const target of ['bc7', 'astc4x4', 'etc2', 'rgba8'] as const) {
      const texture: TextureCommand = { op: 'createTexture', id: 4, target, srgb: true, width: 4, height: 4, levels: [new Uint8Array(levelBytes(target, 4, 4, 0))] };
      expect(createResourceLedger().check({ seq: 1, commands: [texture, maskedMaterial(1, [255, 255, 255, 255], 4, 0.5)] }, held).ok, target).toBe(true);
    }
  });
});

describe('uvsOf and normalsOf: the reference decode of a mesh\'s uv and normal', () => {
  it('decodes pms1 uv with the mesh decode and terrain uv as stored', () => {
    const quad = pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }], [0, 1, 1, 1, 1, 0, 0, 0]);
    expect(Array.from(uvsOf(quad))).toEqual([0, 1, 1, 1, 1, 0, 0, 0]);
    const scaled = pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }], [0.25, 2, 0.75, 2, 0.25, 4]);
    expect(Array.from(uvsOf(scaled))).toEqual([0.25, 2, 0.75, 2, 0.25, 4]);
    const f = new Float32Array([0, 1, 0, 0.5, 0.25, 2, 1.5, 0, 1, 0.75]);
    const terrain: MeshCommand = {
      op: 'createMesh', id: 2, layout: 'terrain', vertices: new Uint8Array(f.buffer),
      decode: { positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [9, 9], uvScale: [9, 9] },
      lods: [{ indices: Uint16Array.of(), parts: Uint32Array.of(0, 0) }],
    };
    expect(Array.from(uvsOf(terrain))).toEqual([0.5, 0.25, 1, 0.75]);
  });

  it('decodes pms1 normals as signed normalised bytes (-127 and -128 are both -1), and answers undefined for terrain, which has none', () => {
    const quad = pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }]);
    expect(Array.from(normalsOf(quad)!)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const tilted = pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }], undefined, [0, 0.6, 0.8]);
    const n = normalsOf(tilted)!;
    expect([n[0], n[1], n[2]]).toEqual([0, Math.fround(76 / 127), Math.fround(102 / 127)]);
    new Int8Array(tilted.vertices.buffer)[8] = -128;
    new Int8Array(tilted.vertices.buffer)[9] = -127;
    const m = normalsOf(tilted)!;
    expect([m[0], m[1]]).toEqual([-1, -1]);
    const terrain: MeshCommand = { ...quad, layout: 'terrain', vertices: new Uint8Array(20) };
    expect(normalsOf(terrain)).toBeUndefined();
  });
});
