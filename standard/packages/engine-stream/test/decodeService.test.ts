import { beforeAll, describe, expect, it } from 'vitest';
import type { MeshResource, HeightfieldResource, TextureResource } from '@pof-std/contracts';
import { commandViolation, levelBytes, type ResourceCommand } from '@pof-std/engine-render3d';
import { buildTerrainMesh, decodePhf1, decodePms1, suffixRange } from '@pof-std/engine-world';
import { TARGET_ORDER, createDecodeService, createTextureCodec, fakeCodec, type DecodeService, type DecodedMeshes, type TextureCodec } from '../src/index.ts';
import { basisBinaries, blobOf, nodeRequire, shard, textureBlob, textures } from './helpers.ts';

const meshes = shard.resources.filter((r): r is MeshResource => r.kind === 'mesh');
const extent = (d: MeshResource): number => d.max[0] - d.min[0];
/** The largest mesh of the miniature world: the building. */
const building = meshes.reduce((a, b) => (extent(b) > extent(a) ? b : a));
const cellField = shard.resources[5] as HeightfieldResource;

const meshViolation = (m: DecodedMeshes): string | undefined => commandViolation({ ...m.command, id: 1 } as ResourceCommand, 0);

let service: DecodeService;
beforeAll(async () => {
  service = createDecodeService(await createTextureCodec(basisBinaries(), { nodeRequire }));
});

describe('textures', () => {
  it('decodes a suffix into a smaller texture', async () => {
    const d = textures.quad16.descriptor;
    const blob = textureBlob('quad16');
    const s = suffixRange(d, 1);
    if (!s) throw new Error('quad16 has no suffix at level 1');
    for (const target of TARGET_ORDER) {
      const t = await service.texture(blob.slice(s.offset, s.offset + s.bytes), false, d, 1, target);
      expect([t.width, t.height]).toEqual([8, 8]);
      expect(t.levels.map((l) => l.length)).toEqual([0, 1, 2, 3].map((k) => levelBytes(target, 8, 8, k)));
      expect(commandViolation({ op: 'createTexture', id: 1, target, srgb: true, width: t.width, height: t.height, levels: t.levels }, 0)).toBeUndefined();
      const whole = await service.texture(blob.slice(), true, d, 1, target);
      expect(whole.levels).toEqual(t.levels);
    }
  });

  it('decodes the whole chain at base 0', async () => {
    const d = textures.quad16.descriptor;
    const t = await service.texture(textureBlob('quad16'), true, d, 0, 'rgba8');
    expect([t.width, t.height, t.levels.length]).toEqual([16, 16, 5]);
    expect(commandViolation({ op: 'createTexture', id: 1, target: 'rgba8', srgb: true, width: 16, height: 16, levels: t.levels }, 0)).toBeUndefined();
  });

  it('refuses a base level that is not block aligned', async () => {
    const levels = Array.from({ length: 11 }, (_, k) => ({ offset: 100 + k * 16, bytes: 16, sha256: 'a'.repeat(64) }));
    const d: TextureResource = { ...textures.quad16.descriptor, width: 1296, height: 1296, levels, sha256: 'b'.repeat(64), bytes: 100 + 11 * 16 };
    const fake = createDecodeService(fakeCodec());
    await expect(fake.texture(new Uint8Array(d.bytes), true, d, 3, 'bc7')).rejects.toThrow(new RegExp(`${'b'.repeat(64)}.*level 3`));
    // rgba8 has no block rule: the same base decodes.
    const t = await fake.texture(new Uint8Array(d.bytes), true, d, 3, 'rgba8');
    expect([t.width, t.height, t.levels.length]).toEqual([162, 162, 8]);
  });

  it('refuses a base out of range, a range of the wrong length and a level of the wrong inflated size', async () => {
    const d = textures.quad16.descriptor;
    const blob = textureBlob('quad16');
    await expect(service.texture(blob.slice(), true, d, 5, 'bc7')).rejects.toThrow(new RegExp(`${d.sha256}.*level 5`));
    await expect(service.texture(blob.slice(0, 500), true, d, 0, 'bc7')).rejects.toThrow(/500/);
    const s = suffixRange(d, 1);
    if (!s) throw new Error('no suffix');
    await expect(service.texture(blob.slice(s.offset, s.offset + s.bytes + 1), false, d, 1, 'bc7')).rejects.toThrow(new RegExp(d.sha256));
    const lying: TextureResource = { ...d, width: 32, height: 32, levels: [...d.levels, d.levels[4]] };
    await expect(service.texture(blob.slice(), true, lying, 0, 'bc7')).rejects.toThrow(new RegExp(`${d.sha256}.*level 0`));
  });

  it('never reads past the range when a level offset lies outside it', async () => {
    const d = textures.quad16.descriptor;
    const outside: TextureResource = { ...d, levels: d.levels.map((l, k) => (k === 0 ? { ...l, offset: d.bytes - 10 } : l)) };
    await expect(createDecodeService(fakeCodec()).texture(new Uint8Array(d.bytes), true, outside, 0, 'bc7')).rejects.toThrow(/level 0/);
  });

  it('leaves its input intact in process', async () => {
    const d = textures.quad16.descriptor;
    const blob = textureBlob('quad16');
    const before = blob.slice();
    await service.texture(blob, true, d, 0, 'bc7');
    expect(blob).toEqual(before);
    const m = blobOf(building);
    await service.mesh(m, building);
    expect(m.byteLength).toBe(building.bytes);
  });

  it('refuses a descriptor it cannot trust: too many levels, bad sides, unknown supercompression', async () => {
    const d = textures.quad16.descriptor;
    const fake = createDecodeService(fakeCodec());
    const eight: TextureResource = { ...d, levels: [...d.levels, d.levels[4], d.levels[4], d.levels[4]] };
    await expect(fake.texture(new Uint8Array(d.bytes), true, eight, 0, 'rgba8')).rejects.toThrow(new RegExp(`${d.sha256} level 7: 8 levels is more than the full chain of 5`));
    for (const width of [15, 0, 8196, 1.5, 'x']) {
      await expect(fake.texture(new Uint8Array(d.bytes), true, { ...d, width } as unknown as TextureResource, 0, 'rgba8')).rejects.toThrow(new RegExp(`${d.sha256} level 0: sides`));
    }
    await expect(fake.texture(new Uint8Array(d.bytes), true, { ...d, supercompression: 'lz' } as unknown as TextureResource, 0, 'rgba8')).rejects.toThrow(new RegExp(`${d.sha256} level 0: supercompression lz`));
  });

  it('refuses a zstd level of garbage and a level Basis cannot transcode, naming the texture and level', async () => {
    const d = textures.quad16.descriptor;
    const garbage = textureBlob('quad16');
    garbage.fill(0x55, d.levels[1].offset, d.levels[1].offset + d.levels[1].bytes);
    await expect(service.texture(garbage, true, d, 0, 'bc7')).rejects.toThrow(new RegExp(`${d.sha256} level 1: inflated level size`));
    const refusing: TextureCodec = { ...fakeCodec(), transcode: () => { throw new Error('Basis could not transcode a 4x4 UASTC level to bc7'); } };
    await expect(createDecodeService(refusing).texture(textureBlob('quad16'), true, d, 2, 'bc7')).rejects.toThrow(new RegExp(`${d.sha256} level 2: Basis could not transcode`));
  });

  it('reports inflate and transcode time separately', async () => {
    const spin = (ms: number): void => {
      const end = performance.now() + ms;
      while (performance.now() < end) { /* busy */ }
    };
    const fake = fakeCodec();
    const slow: TextureCodec = {
      inflate: (l, s, n) => (spin(4), fake.inflate(l, s, n)),
      transcode: (u, w, h, t) => (spin(1), fake.transcode(u, w, h, t)),
    };
    const d = textures.quad16.descriptor;
    const t = await createDecodeService(slow).texture(textureBlob('quad16'), true, d, 0, 'bc7');
    expect(t.ms.inflate).toBeGreaterThanOrEqual(4 * 5);
    expect(t.ms.transcode).toBeGreaterThanOrEqual(1 * 5);
    expect(t.ms.inflate).toBeGreaterThan(t.ms.transcode);
    // The decode's own duration, measured where it runs: the whole call, so it holds both parts and nothing of a caller's wait.
    expect(t.workMs).toBeGreaterThanOrEqual(t.ms.inflate + t.ms.transcode);
    expect(t.workMs).toBeLessThan(t.ms.inflate + t.ms.transcode + 50);
  });
});

describe('meshes', () => {
  it('builds a pms1 mesh command with every LOD and one part per slot', async () => {
    const blob = blobOf(building);
    const r = await decodePms1(blob);
    if (!r.ok) throw new Error(r.detail);
    const h = r.value.header;
    const m = await service.mesh(blob.slice(), building);
    expect(meshViolation(m)).toBeUndefined();
    expect(m.command.layout).toBe('pms1');
    expect(m.command.vertices.length).toBe(h.vertexCount * 24);
    expect(m.command.decode).toEqual({ positionOffset: h.positionOffset, positionScale: h.positionScale, uvOffset: h.uvOffset, uvScale: h.uvScale });
    expect(h.lodCount).toBeGreaterThan(1);
    expect(m.command.lods.length).toBe(h.lodCount);
    m.command.lods.forEach((lod, k) => {
      expect(lod.indices).toBeInstanceOf(Uint16Array);
      expect(lod.indices).toEqual(r.value.indices[k]);
      expect([...lod.parts]).toEqual(h.lods[k].ranges.flatMap((x) => [x.first, x.count]));
      expect(lod.parts.length / 2).toBe(h.slotCount);
    });
    const corner = Math.hypot(...[0, 1, 2].map((a) => Math.max(Math.abs(building.min[a]), Math.abs(building.max[a]))));
    expect(m.radius).toBeCloseTo(corner, 6);
    expect(m.ms).toBeGreaterThanOrEqual(0);
  });

  it('refuses a mesh blob that does not decode, with the decoder reason', async () => {
    const blob = blobOf(building).slice(0, 40);
    await expect(service.mesh(blob, building)).rejects.toThrow(/truncated|bad-length/);
  });

  it('builds a terrain command with a skirt', async () => {
    const blob = blobOf(cellField);
    const m = await service.terrain(blob.slice(), cellField, { stride: 4, skirtMetres: 4 });
    const h = decodePhf1(blob);
    if (!h.ok) throw new Error(h.detail);
    const want = buildTerrainMesh(h.value, { stride: 4, skirtMetres: 4 });
    expect(want.skirtTriangles).toBeGreaterThan(0);
    expect(meshViolation(m)).toBeUndefined();
    expect(m.command.layout).toBe('terrain');
    expect(m.command.decode).toEqual({ positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [0, 0], uvScale: [1, 1] });
    expect(m.command.vertices).toEqual(new Uint8Array(want.vertices.buffer, want.vertices.byteOffset, want.vertices.byteLength));
    expect(m.command.lods.length).toBe(1);
    expect(m.command.lods[0].indices.length).toBe(3 * (want.surfaceTriangles + want.skirtTriangles));
    expect(m.command.lods[0].parts).toEqual(want.parts);
    expect(m.radius).toBe(want.radius);
  });
});
