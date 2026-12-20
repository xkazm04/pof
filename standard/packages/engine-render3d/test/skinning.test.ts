/**
 * Skinning at the boundary: the `skin1` layout and its rules, its PRS3 code beside the unchanged codes of the other
 * layouts, the PPP1 pose codec and each way it fails closed, the pose rules (`createPoseTable`), and the CPU skinning
 * arithmetic every executor shares.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  IDENTITY_PALETTE, LAYOUT_STRIDE, PMS1_LAYOUT_OFFSETS, POSES_MAGIC, SKIN1_LAYOUT_OFFSETS, UNSUPPORTED_LAYOUT, buildProbeScene, commandViolation, createPoseTable,
  createResourceLedger, decodeBatch, decodeFrame, decodePoses, decodeResources, effectiveBoundsRadius, encodeBatch, encodeFrame, encodePoses, encodeResources,
  jointsOf, normalsOf, paletteOf, pms1Mesh, positionsOf, skin1From, skinDirections, skinJointCount, skinPositions, translateScale, uvsOf, weightsOf,
} from '../src/index.ts';
import type { MeshCommand, PoseBatch, PoseTarget } from '../src/index.ts';

const BAR = [-1, -0.25, 0, 0, -0.25, 0, 0, 0.25, 0, -1, 0.25, 0, 0, -0.25, 0, 1, -0.25, 0, 1, 0.25, 0, 0, 0.25, 0];
const BAR_LOD = [{ indices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] }];
const pmsBar = (): MeshCommand => pms1Mesh(7, BAR, BAR_LOD, [0, 1, 0.5, 1, 0.5, 0, 0, 0, 0.5, 1, 1, 1, 1, 0, 0.5, 0]);
/** Segment A on joint 0, segment B on joint 1; vertex 3 blends 100 / 155 and names joint 2 in a slot of weight 0. */
const JOINTS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const WEIGHTS = [255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 100, 155, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0];
const skinBar = (): MeshCommand => skin1From(pmsBar(), JOINTS, WEIGHTS);

/** A rotation of `deg` degrees about +Y as a 4 x 4 column-major matrix, translated by `t`. */
function aboutY(deg: number, t: readonly [number, number, number] = [0, 0, 0]): Float32Array {
  const c = Math.cos((deg * Math.PI) / 180);
  const s = Math.sin((deg * Math.PI) / 180);
  return Float32Array.of(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, t[0], t[1], t[2], 1);
}

describe('the skin1 layout', () => {
  it('is pms1\'s 24 bytes with joints at 24 and weights at 28, 32 bytes a vertex, decoded as pms1 is', () => {
    expect(LAYOUT_STRIDE.skin1).toBe(32);
    expect(SKIN1_LAYOUT_OFFSETS).toEqual({ ...PMS1_LAYOUT_OFFSETS, joints: 24, weights: 28 });
    const p = pmsBar();
    const s = skinBar();
    expect(s.vertices.length).toBe(8 * 32);
    for (let v = 0; v < 8; v++) expect(Array.from(s.vertices.subarray(v * 32, v * 32 + 24))).toEqual(Array.from(p.vertices.subarray(v * 24, v * 24 + 24)));
    expect(Array.from(positionsOf(s))).toEqual(Array.from(positionsOf(p)));
    expect(Array.from(uvsOf(s))).toEqual(Array.from(uvsOf(p)));
    expect(Array.from(normalsOf(s)!)).toEqual(Array.from(normalsOf(p)!));
    expect(Array.from(jointsOf(s))).toEqual(JOINTS);
    expect(Array.from(weightsOf(s))).toEqual(WEIGHTS);
  });

  it('counts its joints as the largest index in any slot + 1, a slot of weight 0 included', () => {
    expect(skinJointCount(skinBar())).toBe(3);
    expect(skinJointCount(skin1From(pmsBar(), JOINTS.map((j) => (j === 2 ? 0 : j)), WEIGHTS))).toBe(2);
  });

  it('is refused where its weights do not total 255, and by an executor that passes its limits without skinning', () => {
    const bad = skin1From(pmsBar(), JOINTS, WEIGHTS.map((w, i) => (i === 12 ? 101 : w)));
    expect(commandViolation(bad, 0)).toBe('command 0: vertex 3 weights sum to 256, not 255');
    expect(commandViolation(skinBar(), 0)).toBeUndefined(); // no limits: the executor-specific rules are not checked
    expect(commandViolation(skinBar(), 2, { maxTextureSize: 8192, skinning: true })).toBeUndefined();
    for (const limits of [{ maxTextureSize: 8192 }, { maxTextureSize: 8192, skinning: false }]) {
      expect(commandViolation(skinBar(), 2, limits)).toBe(`command 2: ${UNSUPPORTED_LAYOUT}: this executor does not draw skin1 meshes (capabilities.skinning is false)`);
    }
    // The layout's own rules follow it: a stride, then the decode, then the weights.
    expect(commandViolation({ ...skinBar(), vertices: new Uint8Array(24) }, 0, { maxTextureSize: 8192, skinning: true })).toBe('command 0: vertices must be a non-empty multiple of the skin1 stride 32');
    expect(commandViolation({ ...bad, decode: { ...bad.decode, positionScale: [Infinity, 1, 1] } }, 0)).toBe('command 0: decode must be ten finite numbers on skin1');
    expect(commandViolation({ ...pmsBar(), layout: 'quad' as 'pms1' }, 0)).toBe('command 0: layout must be pms1, terrain or skin1');
  });

  it('is refused by the ledger in command order, the first broken rule winning, and a refused batch applies nothing', () => {
    const ledger = createResourceLedger();
    const held = { mesh: [], material: [], texture: [] };
    const r = ledger.check({ seq: 1, commands: [pmsBar(), skinBar(), { op: 'release', kind: 'mesh', id: 99 }] }, held, { maxTextureSize: 8192 });
    expect(r).toEqual({ ok: false, reason: 'failed', detail: `command 1: ${UNSUPPORTED_LAYOUT}: this executor does not draw skin1 meshes (capabilities.skinning is false)` });
    expect(ledger.seq()).toBe(0);
    expect(ledger.check({ seq: 1, commands: [skinBar()] }, held, { maxTextureSize: 8192, skinning: true })).toMatchObject({ ok: true });
  });
});

describe('PRS3 with skin1', () => {
  it('carries skin1 as layout code 3 and round-trips it', () => {
    const buf = encodeResources({ seq: 4, commands: [skinBar()] });
    expect(new DataView(buf).getUint32(20, true)).toBe(3); // header 12, op and id 8, then the layout
    const back = decodeResources(buf);
    expect(back.ok).toBe(true);
    const m = back.ok ? (back.value.commands[0] as MeshCommand) : undefined;
    expect(m?.layout).toBe('skin1');
    expect(Array.from(m!.vertices)).toEqual(Array.from(skinBar().vertices));
    expect(new Uint8Array(encodeResources(back.ok ? back.value : { seq: 0, commands: [] }))).toEqual(new Uint8Array(buf));
  });

  it('refuses a layout code past skin1 as bad-layout, and keeps pms1 at 1 and terrain at 2', () => {
    const buf = encodeResources({ seq: 1, commands: [skinBar()] });
    new DataView(buf).setUint32(20, 4, true);
    expect(decodeResources(buf)).toEqual({ ok: false, reason: 'bad-layout' });
    expect(new DataView(encodeResources({ seq: 1, commands: [pmsBar()] })).getUint32(20, true)).toBe(1);
  });

  it('leaves every existing layout\'s bytes as they were: the committed version 3 fixtures decode and encode back byte for byte', () => {
    const read = (name: string) => {
      const b = readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    };
    const s = buildProbeScene();
    const prs = read('probe-resources-prs3.bin');
    const pwc = read('probe-world-pwc3.bin');
    const pfr = read('probe-frame-pfr3.bin');
    expect(new Uint8Array(encodeResources(s.resources))).toEqual(new Uint8Array(prs));
    expect(new Uint8Array(encodeBatch(s.world))).toEqual(new Uint8Array(pwc));
    expect(new Uint8Array(encodeFrame(s.frame))).toEqual(new Uint8Array(pfr));
    const r = decodeResources(prs);
    const w = decodeBatch(pwc);
    const f = decodeFrame(pfr);
    expect(r.ok && new Uint8Array(encodeResources(r.value))).toEqual(new Uint8Array(prs));
    expect(w.ok && new Uint8Array(encodeBatch(w.value))).toEqual(new Uint8Array(pwc));
    expect(f.ok && new Uint8Array(encodeFrame(f.value))).toEqual(new Uint8Array(pfr));
  });
});

const batch = (over: Partial<PoseBatch> = {}): PoseBatch => ({
  seq: 1,
  handles: Uint32Array.of(65537, 65538),
  jointCounts: Uint16Array.of(3, 1),
  matrices: Float32Array.from([...paletteOf(aboutY(90)), ...IDENTITY_PALETTE, ...paletteOf(translateScale(1, 2, 3, 1)), ...IDENTITY_PALETTE]),
  boundsRadii: Float32Array.of(2.5, 0.5),
  ...over,
});

describe('PPP1, the pose codec', () => {
  it('lays out a header of four u32, the handles, the padded joint counts, the radii and the palettes, and round-trips', () => {
    const b = batch();
    const buf = encodePoses(b);
    expect(buf.byteLength).toBe(16 + 2 * 4 + 4 + 2 * 4 + 4 * 12 * 4);
    const dv = new DataView(buf);
    expect([dv.getUint32(0, true), dv.getUint32(4, true), dv.getUint32(8, true), dv.getUint32(12, true)]).toEqual([POSES_MAGIC, 1, 2, 4]);
    expect(String.fromCharCode(...new Uint8Array(buf, 0, 4))).toBe('PPP1');
    const back = decodePoses(buf);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.value.seq).toBe(1);
    expect(Array.from(back.value.handles)).toEqual(Array.from(b.handles));
    expect(Array.from(back.value.jointCounts)).toEqual([3, 1]);
    expect(Array.from(back.value.boundsRadii)).toEqual(Array.from(b.boundsRadii));
    expect(Array.from(back.value.matrices)).toEqual(Array.from(b.matrices));
    expect(new Uint8Array(encodePoses(back.value))).toEqual(new Uint8Array(buf));
    const empty = decodePoses(encodePoses({ seq: 7, handles: new Uint32Array(0), jointCounts: new Uint16Array(0), matrices: new Float32Array(0), boundsRadii: new Float32Array(0) }));
    expect(empty.ok && empty.value.handles.length).toBe(0);
  });

  it('carries a non-finite number (the rules refuse it), and throws on what it cannot carry', () => {
    const nan = batch({ matrices: batch().matrices.map((v, i) => (i === 5 ? NaN : v)) });
    const back = decodePoses(encodePoses(nan));
    expect(back.ok && Number.isNaN(back.value.matrices[5])).toBe(true);
    expect(() => encodePoses(batch({ jointCounts: Uint16Array.of(3) }))).toThrow(RangeError);
    expect(() => encodePoses(batch({ matrices: new Float32Array(12) }))).toThrow(/disagree/);
    expect(() => encodePoses(batch(), false)).toThrow(/big-endian/);
  });

  it('fails closed on each malformed buffer', () => {
    const good = encodePoses(batch());
    const edit = (f: (dv: DataView, bytes: Uint8Array) => void, b: ArrayBuffer = good): ArrayBuffer => {
      const copy = b.slice(0);
      f(new DataView(copy), new Uint8Array(copy));
      return copy;
    };
    expect(decodePoses(good.slice(0, 15))).toEqual({ ok: false, reason: 'truncated' });
    expect(decodePoses(edit((dv) => dv.setUint32(0, 0x33435750, true)))).toEqual({ ok: false, reason: 'bad-magic' }); // PWC3
    expect(decodePoses(edit((dv) => dv.setUint32(0, 0x32505050, true)))).toEqual({
      ok: false, reason: 'bad-version', detail: 'this buffer is PPP2 (pose layout version 2); this decoder reads PPP1 (pose layout version 1)',
    });
    expect(decodePoses(good.slice(0, good.byteLength - 4))).toEqual({ ok: false, reason: 'bad-length' });
    expect(decodePoses(edit((dv) => dv.setUint32(8, 3, true)))).toEqual({ ok: false, reason: 'bad-length' }); // an entry count the bytes do not hold
    // The joint total says 4 and the bytes hold 4 palettes, but the counts sum to 5.
    expect(decodePoses(edit((dv) => dv.setUint16(16 + 8 + 2, 2, true)))).toEqual({ ok: false, reason: 'bad-length' });
    // Two u16 counts fill their four bytes; three leave two bytes of padding, which must be zero.
    const three = encodePoses({ seq: 1, handles: Uint32Array.of(1, 2, 3), jointCounts: Uint16Array.of(1, 1, 1), matrices: new Float32Array(36), boundsRadii: new Float32Array(3) });
    expect(decodePoses(three).ok).toBe(true);
    expect(decodePoses(edit((_dv, bytes) => { bytes[16 + 12 + 6] = 1; }, three))).toEqual({ ok: false, reason: 'bad-reserved' });
  });
});

describe('the CPU skinning arithmetic', () => {
  const positions = positionsOf(skinBar());
  const joints = jointsOf(skinBar());
  const weights = weightsOf(skinBar());

  it('leaves every vertex exactly where it was under the identity palette, whatever its weights', () => {
    const out = new Float32Array(positions.length);
    skinPositions(positions, joints, weights, [...IDENTITY_PALETTE, ...IDENTITY_PALETTE, ...IDENTITY_PALETTE], out);
    expect(Array.from(out)).toEqual(Array.from(positions));
    // Awkward float32 positions and every split of 255 into two weights.
    const odd = Float32Array.from({ length: 3 * 256 }, (_, i) => Math.fround(Math.sin(i * 12.9898) * 437.5453));
    const j = new Uint8Array(4 * 256).map((_, i) => (i % 4 === 1 ? 1 : 0));
    const w = new Uint8Array(4 * 256).map((_, i) => (i % 4 === 0 ? Math.floor(i / 4) : i % 4 === 1 ? 255 - Math.floor(i / 4) : 0));
    const back = new Float32Array(odd.length);
    skinPositions(odd, j, w, [...IDENTITY_PALETTE, ...IDENTITY_PALETTE], back);
    expect(Array.from(back)).toEqual(Array.from(odd));
  });

  it('turns a rigid segment with its joint and blends a shared vertex by its weights', () => {
    // Joint 1 turned 90 degrees about +Y: +X goes to -Z. Joint 0 and joint 2 stay.
    const palette = [...IDENTITY_PALETTE, ...paletteOf(aboutY(90)), ...IDENTITY_PALETTE];
    const out = new Float64Array(positions.length);
    skinPositions(positions, joints, weights, palette, out);
    // Vertex 5 is (1, -0.25, 0) on joint 1 alone: (0, -0.25, -1).
    expect([out[15], out[16], out[17]].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, -0.25, -1]);
    // Vertex 0 is on joint 0: unchanged.
    expect([out[0], out[1], out[2]]).toEqual([positions[0], positions[1], positions[2]]);
    // Vertex 3, (-1, 0.25, 0) at 100 / 255 on joint 0 and 155 / 255 on joint 1 (whose image is (0, 0.25, 1)).
    const k = 155 / 255;
    const want = [-1 * (1 - k), 0.25, k];
    [out[9], out[10], out[11]].forEach((v, a) => expect(v).toBeCloseTo(want[a], 6));
    // A translation moves the point; a rounded float32 result.
    const moved = new Float32Array(3);
    skinPositions([1, 2, 3], [0, 0, 0, 0], [255, 0, 0, 0], paletteOf(translateScale(0.5, -1, 2, 1)), moved);
    expect(Array.from(moved)).toEqual([1.5, 1, 5]);
  });

  it('turns directions by the rotations alone, not normalised', () => {
    const out = new Float64Array(6);
    // Joint 0 a quarter turn about +Y with a translation, joint 1 the identity.
    skinDirections([0, 0, 1, 0, 0, 1], [0, 0, 0, 0, 0, 1, 0, 0], [255, 0, 0, 0, 128, 127, 0, 0], [...paletteOf(aboutY(90, [5, 5, 5])), ...IDENTITY_PALETTE], out);
    // +Z under a quarter turn about +Y is +X; the translation does not enter.
    expect(Array.from(out.subarray(0, 3)).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1, 0, 0]);
    // Turned at 128 / 255: the blend of +Z and +X, shorter than 1.
    expect(out[3]).toBeCloseTo(128 / 255, 6);
    expect(out[4]).toBe(0);
    expect(out[5]).toBeCloseTo(1 - 128 / 255, 6);
  });

  it('packs a palette entry as the transform without its last row', () => {
    const m = Float32Array.from({ length: 16 }, (_, i) => i + 1);
    expect(paletteOf(m)).toEqual([1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15]);
    expect(effectiveBoundsRadius(1.5)).toBe(1.5);
    expect(effectiveBoundsRadius(1.5, 2.25)).toBe(2.25);
    expect(effectiveBoundsRadius(1.5, 0.5)).toBe(1.5);
  });
});

describe('the pose rules', () => {
  /** Handle 65537 is a skinned row of 3 joints, 65538 one of 1, 65539 a pms1 row; anything else is not live. */
  const target = (h: number): PoseTarget => (h === 65537 ? 3 : h === 65538 ? 1 : h === 65539 ? 'not-skinned' : 'not-live');

  it('applies a whole batch, copies its palettes, follows the resource batch\'s seq rule, and forgets destroyed rows', () => {
    const t = createPoseTable();
    expect(t.seq()).toBe(0);
    expect(t.get(65537)).toBeUndefined();
    const b = batch();
    expect(t.apply({ ...b, seq: 2 }, target)).toEqual({ ok: false, refusal: { reason: 'seq-gap', index: 0 } });
    expect(t.apply(b, target)).toEqual({ ok: true });
    expect(t.seq()).toBe(1);
    expect(t.get(65537)).toMatchObject({ jointCount: 3, boundsRadius: 2.5 });
    expect(Array.from(t.get(65538)!.matrices)).toEqual([...IDENTITY_PALETTE]);
    b.matrices.fill(7); // the caller reuses its arrays
    expect(Array.from(t.get(65537)!.matrices.subarray(0, 12))).toEqual(paletteOf(aboutY(90)));
    expect(t.byteLength()).toBe(4 * 12 * 4);
    t.forget(Uint32Array.of(65537));
    expect(t.get(65537)).toBeUndefined();
    expect(t.get(65538)).toBeDefined();
  });

  it('refuses each broken rule by name at its entry, in order, and a refused batch changes nothing', () => {
    const t = createPoseTable();
    expect(t.apply(batch(), target)).toEqual({ ok: true });
    const before = Array.from(t.get(65537)!.matrices);
    const next = (over: Partial<PoseBatch>) => batch({ seq: 2, ...over });
    const radii = (a: number, b: number) => Float32Array.of(a, b);
    const cases: [PoseBatch, string, number][] = [
      [{ ...next({}), jointCounts: Uint16Array.of(3) }, 'malformed', 0],
      [{ seq: 2 } as unknown as PoseBatch, 'malformed', 0],
      [next({ seq: 3 }), 'seq-gap', 0],
      [next({ handles: Uint32Array.of(65537, 99) }), 'stale-handle', 1],
      [next({ handles: Uint32Array.of(65537, 65537), jointCounts: Uint16Array.of(3, 3), matrices: new Float32Array(72) }), 'duplicate-handle', 1],
      [next({ handles: Uint32Array.of(65537, 65539) }), 'not-skinned', 1],
      [next({ jointCounts: Uint16Array.of(2, 2) }), 'joint-count', 0],
      [next({ matrices: batch().matrices.map((v, i) => (i === 40 ? Infinity : v)) }), 'non-finite', 1],
      [next({ matrices: batch().matrices.map((v, i) => (i === 3 ? NaN : v)) }), 'non-finite', 0],
      [next({ boundsRadii: radii(2.5, NaN) }), 'non-finite', 1],
      [next({ boundsRadii: radii(-1, 0.5) }), 'negative-bounds', 0],
      // The first entry is good: it must not be applied when the second is refused.
      [next({ matrices: Float32Array.from([...IDENTITY_PALETTE, ...IDENTITY_PALETTE, ...IDENTITY_PALETTE, ...IDENTITY_PALETTE]), boundsRadii: radii(1, -0.5) }), 'negative-bounds', 1],
      // A stale handle is named before a not-skinned one, whatever the entry order of the rules after it.
      [next({ handles: Uint32Array.of(99, 65539) }), 'stale-handle', 0],
    ];
    for (const [b, reason, index] of cases) {
      expect(t.apply(b, target), reason).toEqual({ ok: false, refusal: { reason, index } });
      expect(t.seq()).toBe(1);
      expect(Array.from(t.get(65537)!.matrices)).toEqual(before);
      expect(t.get(65537)!.boundsRadius).toBe(2.5);
    }
    expect(t.apply(next({}), target)).toEqual({ ok: true });
    expect(t.seq()).toBe(2);
  });
});
