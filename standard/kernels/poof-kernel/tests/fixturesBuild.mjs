/**
 * The kernel's decoder fixtures for boundary version 3 (PRS3, PWC3, PFR3), built with the TypeScript encoders of
 * `@pof-std/engine-render3d` so `cargo test` can prove the Rust decoders read exactly what the boundary writes. `build()`
 * is pure: it answers every fixture file by its path under `tests/fixtures-v3/`. `fixtures.mjs` writes them;
 * `engine-exec-wgpu/test/kernelFixtures.test.ts` compares them with the committed files, so a change to an encoder that
 * would leave them stale fails the gate.
 *
 * Until the kernel is ported to version 3 (the phase 3 plan's Task 13) its Rust tests still read `tests/fixtures/`, the
 * version 2 fixtures as committed at the end of phase 2, which nothing regenerates any more; Task 13 points them here.
 *
 * Valid fixtures: one resource batch (a u16 mesh, a u32 mesh, a multi-LOD multi-part mesh, a terrain mesh, a five-level
 * texture per target, materials with every field, kind, family and coverage among them, a release of every kind), one
 * world batch with parts, tints, light samples and setAttributes, and frames with and without a draw list, with each
 * debug output, with lighting, with a shadow block, and with everything at once. `expected.json` holds what the TypeScript decoders read back from
 * each of them (byte arrays as their length and FNV-1a hash), and for each malformed fixture the refusal the TypeScript
 * decoder gives; every malformed file is checked against that decoder as it is built.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ROW_PART, TEXTURE_ROLES, TEXTURE_TARGETS, decodeBatch, decodeFrame, decodeResources, emptyBatch, encodeBatch, encodeFrame, encodeResources, levelBytes,
  ortho, pms1Mesh,
} from '../../../packages/engine-render3d/src/index.ts';


/** FNV-1a over the bytes of a typed array view. */
function fnv(a) {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 0x811c9dc5;
  for (const x of b) h = Math.imul(h ^ x, 0x01000193) >>> 0;
  return h;
}

/** Deterministic bytes. */
function bytes(n, seed) {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

const blob = (a) => ({ length: a.byteLength, hash: fnv(a) });

/** Every fixture file, by its path under tests/fixtures/. */
export function build() {
  const files = {};
  // ---- resources ----------------------------------------------------------------------------------------------------

  const u16Mesh = pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0.5], [{ indices: [0, 1, 2] }], [0, 0, 1, 0, 0, 1, 1, 1]);
  const u32Base = pms1Mesh(2, [0, 0, 0, 2, 0, 0, 0, 2, 0, 2, 2, 0], [{ indices: [0, 1, 2, 2, 1, 3] }]);
  const u32Mesh = { ...u32Base, lods: [{ indices: Uint32Array.of(0, 1, 2, 2, 1, 3), parts: Uint32Array.of(0, 6) }] };
  const multi = pms1Mesh(3, [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 2, 0, 0, 2, 1, 0], [
    { indices: [0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2], parts: [0, 6, 6, 6] },
    { indices: [0, 1, 2, 1, 4, 5], parts: [0, 3, 3, 3] },
    { indices: [0, 4, 5], parts: [0, 3, 0, 3] },
  ]);
  const terrainVertices = new Uint8Array(4 * 20);
  {
    const dv = new DataView(terrainVertices.buffer);
    [[0, 1.5, 0, 0, 0], [8, 2.25, 0, 1, 0], [0, 3, 8, 0, 1], [8, -0.75, 8, 1, 1]].forEach((v, i) => v.forEach((x, k) => dv.setFloat32(i * 20 + k * 4, x, true)));
  }
  const terrain = {
    op: 'createMesh', id: 4, layout: 'terrain', vertices: terrainVertices,
    decode: { positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [0, 0], uvScale: [1, 1] },
    lods: [{ indices: Uint16Array.of(0, 2, 1, 1, 2, 3), parts: Uint32Array.of(0, 6) }],
  };
  const textures = TEXTURE_TARGETS.map((target, k) => ({
    op: 'createTexture', id: 10 + k, target, srgb: k % 2 === 0, width: 16, height: 16,
    levels: [0, 1, 2, 3, 4].map((l) => bytes(levelBytes(target, 16, 16, l), 100 * k + l)),
  }));
  const materials = [
    { op: 'createMaterial', id: 20, baseColor: [1, 128, 254, 77], textures: [10, 11, 12, 13, 4294967295], uv: [2, 0.5, -0.25, 1.125], wrap: 'clamp', vertexColor: 'tint', normalSpace: 'world', kind: 'standard', family: 'painted', coverage: 'masked', alphaCutoff: 0.375 },
    { op: 'createMaterial', id: 21, baseColor: [255, 0, 9, 255], textures: [0, 0, 0, 0, 0], uv: [1, 1, 0, 0], wrap: 'repeat', vertexColor: 'none', normalSpace: 'tangent', kind: 'water', coverage: 'opaque' },
    { op: 'createMaterial', id: 22, baseColor: [0, 0, 0, 0], textures: [13, 0, 0, 0, 0], uv: [1, 1, 0, 0], wrap: 'repeat', vertexColor: 'none', normalSpace: 'none', kind: 'standard', family: 'ground', coverage: 'opaque' },
  ];
  const releases = [
    { op: 'release', kind: 'mesh', id: 1 },
    { op: 'release', kind: 'material', id: 21 },
    { op: 'release', kind: 'texture', id: 12 },
  ];
  const resources = { seq: 7, commands: [u16Mesh, u32Mesh, multi, terrain, ...textures, ...materials, ...releases] };

  function describeCommand(c) {
    if (c.op === 'createMesh') {
      const d = c.decode;
      return {
        op: c.op, id: c.id, layout: c.layout, vertices: blob(c.vertices),
        decode: [...d.positionOffset, ...d.positionScale, ...d.uvOffset, ...d.uvScale],
        indexWidth: c.lods[0].indices instanceof Uint16Array ? 16 : 32,
        lods: c.lods.map((l) => ({ indices: Array.from(l.indices), parts: Array.from(l.parts) })),
      };
    }
    if (c.op === 'createTexture') {
      return { op: c.op, id: c.id, target: c.target, srgb: c.srgb, width: c.width, height: c.height, levels: c.levels.map(blob) };
    }
    if (c.op === 'createMaterial') {
      return {
        op: c.op, id: c.id, baseColor: c.baseColor, textures: c.textures, uv: c.uv, wrap: c.wrap, vertexColor: c.vertexColor, normalSpace: c.normalSpace,
        kind: c.kind, family: c.family ?? null, coverage: c.coverage, alphaCutoff: c.alphaCutoff ?? null,
      };
    }
    return { op: c.op, kind: c.kind, id: c.id };
  }

  // ---- world --------------------------------------------------------------------------------------------------------

  const world = emptyBatch(3);
  world.create = {
    handles: Uint32Array.of(5, 6, 7), entityIds: Uint32Array.of(50, 4000000000, 70), meshes: Uint32Array.of(1, 2, 3),
    materials: Uint32Array.of(20, 21, 22), parts: Uint32Array.of(0, 2, 1), boundsRadii: Float32Array.of(0.5, 1.25, 3),
    transforms: Float32Array.from({ length: 48 }, (_, i) => i * 0.25 - 3),
    tints: Uint8Array.of(255, 249, 238, 255, 0, 1, 2, 3, 200, 100, 50, 25), lights: Uint8Array.of(255, 255, 0, 128, 7, 9),
  };
  world.transform = { handles: Uint32Array.of(5, 9), transforms: Float32Array.from({ length: 32 }, (_, i) => 100 + i) };
  world.setAttributes = { handles: Uint32Array.of(9, 5, 4000000000), tints: Uint8Array.from({ length: 12 }, (_, i) => 240 - i), lights: Uint8Array.of(1, 2, 3, 4, 5, 6) };
  world.destroy = { handles: Uint32Array.of(2) };

  const describeWorld = (b) => ({
    revision: b.revision,
    create: Object.fromEntries(Object.entries(b.create).map(([k, v]) => [k, Array.from(v)])),
    transform: { handles: Array.from(b.transform.handles), transforms: Array.from(b.transform.transforms) },
    setAttributes: Object.fromEntries(Object.entries(b.setAttributes).map(([k, v]) => [k, Array.from(v)])),
    destroy: { handles: Array.from(b.destroy.handles) },
  });

  // ---- frames -------------------------------------------------------------------------------------------------------

  const view = Float32Array.from({ length: 16 }, (_, i) => (i % 5 === 0 ? 1 : i * 0.125));
  const base = { frame: 41, tick: 40, alpha: 0.375, view, projection: ortho(-2, 2, -1, 1, 0.5, 100), viewport: { width: 320, height: 180 }, resetHistory: false };
  const list = { handles: Uint32Array.of(7, 5, 4000000000, 6, 1), lods: Uint8Array.of(0, 2, 1, 255, 3) };
  // Every number of the lighting and shadow blocks is one a float32 holds exactly, so the description compares exactly.
  const lighting = {
    look: 'stylised-v1', lookHash: 0x89abcdef, sunDirection: [0, 0.5, 0.75], sunRadiance: [3, 2.5, 2], skyZenith: [0.25, 0.5, 1], skyHorizon: [0.75, 1, 1.25],
    ground: [0.5, 0.25, 0.125], fogDensity: 0.0078125, fogHeightFalloff: 0.00390625, exposure: 0.25,
  };
  const shadow = {
    viewProjection: ortho(-32, 32, -32, 32, 1, 200), mapSize: 1024, texelWorld: 0.0625, depthBias: 0.125, normalBias: 0.03125, fadeStart: 0.75,
    draw: { handles: Uint32Array.of(9, 8, 4000000000), lods: Uint8Array.of(0, 1, 255), parts: Uint16Array.of(ROW_PART, 1, 0) },
  };
  const debugOutputs = [
    ...TEXTURE_ROLES.map((role) => ({ kind: 'role', role })),
    { kind: 'normal' }, { kind: 'visibility' }, { kind: 'ambient' }, { kind: 'roughness' }, { kind: 'radiance', max: 2.5 },
  ];
  const debugName = (d) => (d.kind === 'role' ? `role-${d.role}` : d.kind);
  const frames = {
    'frame-plain': base,
    'frame-list': { ...base, frame: 42, resetHistory: true, draw: list },
    'frame-lit': { ...base, frame: 43, lighting },
    'frame-lit-unknown-look': { ...base, frame: 44, lighting: { ...lighting, look: 'no-such-look-v9!', lookHash: 0xffffffff } },
    'frame-shadow': { ...base, frame: 45, lighting, shadow },
    'frame-shadow-no-casters': { ...base, frame: 46, lighting, shadow: { ...shadow, draw: { handles: new Uint32Array(0), lods: new Uint8Array(0), parts: new Uint16Array(0) } } },
    'frame-shadow-without-lighting': { ...base, frame: 47, shadow },
    'frame-everything': { ...base, frame: 48, resetHistory: true, draw: list, lighting, shadow, debugOutput: { kind: 'radiance', max: 4 } },
    // A stored role needs no lighting; the lit outputs carry it (the rule that they need it is the executor's, not the codec's).
    ...Object.fromEntries(debugOutputs.map((d, i) => [`frame-debug-${debugName(d)}`, {
      ...base, frame: 50 + i, debugOutput: d, ...(i % 2 === 0 ? { draw: list } : {}), ...(d.kind === 'role' ? {} : { lighting }),
    }])),
  };
  const describeFrame = (f) => ({
    frame: f.frame, tick: f.tick, alpha: f.alpha, view: Array.from(f.view), projection: Array.from(f.projection), width: f.viewport.width, height: f.viewport.height,
    resetHistory: f.resetHistory, debugOutput: f.debugOutput ?? null,
    draw: f.draw ? { handles: Array.from(f.draw.handles), lods: Array.from(f.draw.lods) } : null,
    lighting: f.lighting ?? null,
    shadow: f.shadow ? {
      viewProjection: Array.from(f.shadow.viewProjection), mapSize: f.shadow.mapSize, texelWorld: f.shadow.texelWorld, depthBias: f.shadow.depthBias,
      normalBias: f.shadow.normalBias, fadeStart: f.shadow.fadeStart,
      draw: { handles: Array.from(f.shadow.draw.handles), lods: Array.from(f.shadow.draw.lods), parts: Array.from(f.shadow.draw.parts) },
    } : null,
  });

  // ---- write --------------------------------------------------------------------------------------------------------

  const expected = { valid: {}, malformed: [] };

  function valid(name, buf, decode, describe) {
    files[`${name}.bin`] = new Uint8Array(buf);
    const r = decode(buf.slice(0));
    if (!r.ok) throw new Error(`${name} does not decode in TypeScript: ${r.reason}`);
    expected.valid[name] = describe(r.value);
  }

  const resourcesBuf = encodeResources(resources);
  valid('resources', resourcesBuf, decodeResources, (b) => ({ seq: b.seq, commands: b.commands.map(describeCommand) }));
  const worldBuf = encodeBatch(world);
  valid('world', worldBuf, decodeBatch, describeWorld);
  const frameBufs = {};
  for (const [name, f] of Object.entries(frames)) {
    frameBufs[name] = encodeFrame(f);
    valid(name, frameBufs[name], decodeFrame, describeFrame);
  }

  /** A copy of `buf` with `edit` applied to its DataView, truncated to `length` when given. */
  function mutate(buf, edit, length) {
    const out = buf.slice(0, length ?? buf.byteLength);
    if (edit) edit(new DataView(out), new Uint8Array(out));
    return out;
  }

  const decoders = { world: decodeBatch, resources: decodeResources, frame: decodeFrame };
  function malformed(layout, reason, variant, buf) {
    const r = decoders[layout](buf.slice(0));
    if (r.ok || r.reason !== reason) throw new Error(`${layout} ${variant}: TypeScript answers ${r.ok ? 'ok' : r.reason}, not ${reason}`);
    const file = `malformed/${layout}-${variant}.bin`;
    files[file] = new Uint8Array(buf);
    expected.malformed.push({ file, layout, reason });
  }

  /** Byte offset of command `n` of a PRS2 buffer. */
  function commandAt(buf, n) {
    const r = decodeResources(buf.slice(0));
    if (!r.ok) throw new Error('commandAt: the batch does not decode');
    // Re-encode the first n commands to find where command n starts.
    return encodeResources({ seq: 0, commands: r.value.commands.slice(0, n) }).byteLength;
  }
  const one = (c) => encodeResources({ seq: 1, commands: [c] });

  // world
  malformed('world', 'truncated', 'short-header', mutate(worldBuf, null, 20));
  malformed('world', 'bad-version', 'magic-pwc2', mutate(worldBuf, (dv) => dv.setUint32(0, 0x32435750, true)));
  // Three creates: their six light bytes pad to eight, after 24 header bytes and 3 x (24 + 64 + 4) of the other columns.
  const createLightPad = 24 + 3 * (6 * 4 + 64 + 4) + 6;
  malformed('world', 'bad-reserved', 'create-light-padding', mutate(worldBuf, (_, u8) => { u8[createLightPad + 1] = 1; }));
  // Three attribute entries: their six light bytes pad to eight, right before the one destroy handle.
  malformed('world', 'bad-reserved', 'attribute-light-padding', mutate(worldBuf, (_, u8) => { u8[worldBuf.byteLength - 4 - 1] = 1; }));
  malformed('world', 'bad-length', 'huge-attribute-count', mutate(worldBuf, (dv) => dv.setUint32(16, 0xffffffff, true)));
  malformed('world', 'bad-length', 'one-word-short', mutate(worldBuf, null, worldBuf.byteLength - 4));
  malformed('world', 'bad-length', 'huge-count', mutate(worldBuf, (dv) => dv.setUint32(8, 0xffffffff, true)));

  // resources
  malformed('resources', 'truncated', 'short-header', mutate(resourcesBuf, null, 8));
  malformed('resources', 'bad-version', 'magic-prs2', mutate(resourcesBuf, (dv) => dv.setUint32(0, 0x32535250, true)));
  malformed('resources', 'truncated', 'cut-in-a-texture', mutate(resourcesBuf, null, commandAt(resourcesBuf, 6) + 40));
  malformed('resources', 'truncated', 'huge-vertex-bytes', mutate(one(u16Mesh), (dv) => dv.setUint32(24, 0xfffffff0, true)));
  malformed('resources', 'truncated', 'huge-level-count', mutate(one(textures[3]), (dv) => dv.setUint32(36, 0xffffffff, true)));
  malformed('resources', 'bad-length', 'trailing-word', (() => {
    const b = new Uint8Array(resourcesBuf.byteLength + 4);
    b.set(new Uint8Array(resourcesBuf));
    return b.buffer;
  })());
  malformed('resources', 'bad-op', 'op-9', mutate(one(materials[1]), (dv) => dv.setUint32(12, 9, true)));
  malformed('resources', 'bad-kind', 'kind-4', mutate(one(releases[0]), (dv) => dv.setUint32(20, 4, true)));
  // Code 3 is skin1 (skinning, additive to version 3): 4 is the first code no layout has. A KNOWN GAP until the kernel is
  // ported (phase 3 Task 13): the TypeScript PRS3 decoder takes layout code 3 at version 3 and the Rust one refuses it as
  // bad-layout, so the two decoders disagree on it. No skin1 mesh reaches the kernel today: its adapter reports no
  // skinning, so the shared ledger refuses one as unsupported-layout before encoding. The port must decode code 3 as
  // skin1, or keep refusing it by name, and add a valid skin1 fixture here.
  malformed('resources', 'bad-layout', 'layout-4', mutate(one(u16Mesh), (dv) => dv.setUint32(20, 4, true)));
  malformed('resources', 'bad-index-width', 'width-8', mutate(one(u16Mesh), (dv) => dv.setUint32(28, 8, true)));
  malformed('resources', 'bad-target', 'target-5', mutate(one(textures[0]), (dv) => dv.setUint32(20, 5, true)));
  malformed('resources', 'bad-target', 'target-0', mutate(one(textures[0]), (dv) => dv.setUint32(20, 0, true)));
  malformed('resources', 'bad-enum', 'srgb-2', mutate(one(textures[0]), (dv) => dv.setUint32(24, 2, true)));
  // A material: op, id, 4 colour bytes, 5 texture ids, 4 uv floats, then wrap, vertexColor, normalSpace, reserved.
  const enumAt = 12 + 8 + 4 + 20 + 16;
  malformed('resources', 'bad-enum', 'wrap-2', mutate(one(materials[0]), (_, u8) => { u8[enumAt] = 2; }));
  malformed('resources', 'bad-enum', 'vertex-color-2', mutate(one(materials[0]), (_, u8) => { u8[enumAt + 1] = 2; }));
  malformed('resources', 'bad-enum', 'normal-space-3', mutate(one(materials[0]), (_, u8) => { u8[enumAt + 2] = 3; }));
  malformed('resources', 'bad-reserved', 'material-reserved', mutate(one(materials[0]), (_, u8) => { u8[enumAt + 3] = 1; }));
  // Then kind, family, coverage, reserved, and the four cutoff bytes.
  malformed('resources', 'bad-enum', 'kind-2', mutate(one(materials[0]), (_, u8) => { u8[enumAt + 4] = 2; }));
  malformed('resources', 'bad-enum', 'family-9', mutate(one(materials[0]), (_, u8) => { u8[enumAt + 5] = 9; }));
  malformed('resources', 'bad-enum', 'coverage-2', mutate(one(materials[0]), (_, u8) => { u8[enumAt + 6] = 2; }));
  malformed('resources', 'bad-reserved', 'material-reserved-2', mutate(one(materials[0]), (_, u8) => { u8[enumAt + 7] = 1; }));
  malformed('resources', 'bad-reserved', 'opaque-with-cutoff', mutate(one(materials[1]), (dv) => dv.setFloat32(enumAt + 8, 0.5, true)));
  malformed('resources', 'truncated', 'material-without-cutoff', mutate(one(materials[0]), null, enumAt + 8));
  // The u16 mesh has 3 indices (6 bytes), so its index section carries 2 bytes of padding; 4 vertices of 24 bytes carry none.
  const u16Buf = one(u16Mesh);
  malformed('resources', 'bad-reserved', 'index-padding', mutate(u16Buf, (_, u8) => { u8[u16Buf.byteLength - 1] = 1; }));
  // A terrain mesh of one 20-byte vertex... vertex bytes are always a multiple of 4 in a valid mesh, so pad an odd byte count by hand.
  const oddVertices = { ...terrain, vertices: terrainVertices.subarray(0, 21) };
  const oddBuf = one(oddVertices);
  malformed('resources', 'bad-reserved', 'vertex-padding', mutate(oddBuf, (_, u8) => { u8[12 + 8 + 56 + 21] = 7; }));
  const oddLevel = { ...textures[3], width: 1, height: 1, levels: [bytes(3, 9)] };
  const oddLevelBuf = one(oddLevel);
  malformed('resources', 'bad-reserved', 'level-padding', mutate(oddLevelBuf, (_, u8) => { u8[oddLevelBuf.byteLength - 1] = 1; }));

  // frames
  const listBuf = frameBufs['frame-list'];
  malformed('frame', 'truncated', 'short', mutate(frameBufs['frame-plain'], null, 100));
  // The fixed part is 160 bytes; a draw list's count follows it.
  malformed('frame', 'truncated', 'list-count-only', mutate(listBuf, null, 162));
  malformed('frame', 'truncated', 'huge-list', mutate(listBuf, (dv) => dv.setUint32(160, 0xffffffff, true)));
  malformed('frame', 'bad-version', 'magic-pfr2', mutate(listBuf, (dv) => dv.setUint32(0, 0x32524650, true)));
  malformed('frame', 'bad-flags', 'bit-8', mutate(listBuf, (dv) => dv.setUint32(16, dv.getUint32(16, true) | 256, true)));
  malformed('frame', 'bad-flags', 'bit-31', mutate(listBuf, (dv) => dv.setUint32(16, dv.getUint32(16, true) | 0x80000000, true)));
  malformed('frame', 'bad-flags', 'debug-11', mutate(listBuf, (dv) => dv.setUint32(16, (dv.getUint32(16, true) & 15) | (11 << 4), true)));
  malformed('frame', 'bad-flags', 'debug-15', mutate(listBuf, (dv) => dv.setUint32(16, (dv.getUint32(16, true) & 15) | (15 << 4), true)));
  malformed('frame', 'bad-reserved', 'debug-range-without-radiance', mutate(listBuf, (dv) => dv.setFloat32(28, 2, true)));
  malformed('frame', 'bad-reserved', 'debug-range-on-normal', mutate(frameBufs['frame-debug-normal'], (dv) => dv.setFloat32(28, 2, true)));
  // The lighting block follows the fixed part of a frame without a draw list: 16 look bytes, the hash, eighteen floats.
  const litBuf = frameBufs['frame-lit'];
  malformed('frame', 'truncated', 'lighting-cut', mutate(litBuf, null, 160 + 91));
  malformed('frame', 'bad-look', 'look-empty', mutate(litBuf, (_, u8) => { u8.fill(0, 160, 176); }));
  malformed('frame', 'bad-look', 'look-space', mutate(litBuf, (_, u8) => { u8[162] = 0x20; }));
  malformed('frame', 'bad-look', 'look-high-byte', mutate(litBuf, (_, u8) => { u8[162] = 0xe9; }));
  malformed('frame', 'bad-look', 'look-after-zero', mutate(litBuf, (_, u8) => { u8[175] = 0x61; }));
  // The shadow block follows: 64 projection bytes, the map size, four floats, the caster count at +84, then the arrays.
  const shadowBuf = frameBufs['frame-shadow'];
  const shadowAt = 160 + 92;
  malformed('frame', 'truncated', 'shadow-cut', mutate(shadowBuf, null, shadowAt + 80));
  malformed('frame', 'truncated', 'huge-caster-count', mutate(shadowBuf, (dv) => dv.setUint32(shadowAt + 84, 0xffffffff, true)));
  malformed('frame', 'truncated', 'caster-arrays-cut', mutate(shadowBuf, null, shadowBuf.byteLength - 4));
  // Three casters: six part bytes pad to eight, three lod bytes pad to four.
  malformed('frame', 'bad-reserved', 'caster-part-padding', mutate(shadowBuf, (_, u8) => { u8[shadowBuf.byteLength - 4 - 1] = 1; }));
  malformed('frame', 'bad-reserved', 'caster-lod-padding', mutate(shadowBuf, (_, u8) => { u8[shadowBuf.byteLength - 1] = 1; }));
  malformed('frame', 'bad-length', 'shadow-with-tail', (() => {
    const b = new Uint8Array(shadowBuf.byteLength + 4);
    b.set(new Uint8Array(shadowBuf));
    return b.buffer;
  })());
  malformed('frame', 'bad-length', 'plain-with-tail', (() => {
    const b = new Uint8Array(frameBufs['frame-plain'].byteLength + 4);
    b.set(new Uint8Array(frameBufs['frame-plain']));
    return b.buffer;
  })());
  malformed('frame', 'bad-length', 'list-with-tail', (() => {
    const b = new Uint8Array(listBuf.byteLength + 4);
    b.set(new Uint8Array(listBuf));
    return b.buffer;
  })());
  malformed('frame', 'bad-reserved', 'lod-padding', mutate(listBuf, (_, u8) => { u8[listBuf.byteLength - 1] = 1; }));

  files['expected.json'] = new TextEncoder().encode(`${JSON.stringify(expected, null, 1)}\n`);
  return files;
}
