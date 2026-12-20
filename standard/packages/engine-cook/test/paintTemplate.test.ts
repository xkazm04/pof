/**
 * The paintable template (phase 3, Task 11, plan P19): islands rasterised from the UV triangles, the six template
 * images and the parts table, the seams found from the meshes, the flat rasteriser, and byte-identical output.
 */
import { describe, expect, it } from 'vitest';
import { GUIDE_COLOUR, decodePng, encodePng, isPng, islandLabels, placeMesh, rasterize, seamsOf, templateImages } from '../src/index.ts';
import { FIXTURE_SIZE, RECT_A, RECT_B, fixtureAsset } from './paintFixture.ts';

const px = (img: { width: number; rgba: Uint8Array }, x: number, y: number): number[] => [...img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

describe('islandLabels', () => {
  it('labels every pixel centre inside an island with its index and nothing else', () => {
    const { labels, overlaps } = islandLabels(fixtureAsset());
    expect(overlaps).toBe(0);
    const count = [0, 0];
    for (const l of labels) if (l >= 0) count[l]++;
    expect(count).toEqual([(RECT_A[2] - RECT_A[0]) * (RECT_A[3] - RECT_A[1]), (RECT_B[2] - RECT_B[0]) * (RECT_B[3] - RECT_B[1])]);
    expect(labels[20 * FIXTURE_SIZE + 20]).toBe(0);
    expect(labels[20 * FIXTURE_SIZE + 80]).toBe(1);
    expect(labels[20 * FIXTURE_SIZE + 66]).toBe(-1);
  });

  it('counts the pixels two islands both claim', () => {
    expect(islandLabels(fixtureAsset({ overlap: true })).overlaps).toBeGreaterThan(0);
  });
});

describe('seamsOf', () => {
  it('finds the edge two islands share in space, once, with both sides', () => {
    const seams = seamsOf(fixtureAsset());
    expect(seams.length).toBe(1);
    expect(seams[0].islands).toEqual([0, 1]);
    // Side A is island A's right edge (x 56), side B island B's left edge (x 76).
    expect(seams[0].a.map((p) => Math.round(p[0] * FIXTURE_SIZE))).toEqual([56, 56]);
    expect(seams[0].b.map((p) => Math.round(p[0] * FIXTURE_SIZE))).toEqual([76, 76]);
  });
});

describe('templateImages', () => {
  const t = templateImages(fixtureAsset());

  it('writes the six images at the texture size, and a parts table naming every part with its colour', () => {
    expect(Object.keys(t.images).sort()).toEqual(['preview-back', 'preview-front', 'preview-turned', 'template-guides', 'template-islands', 'template-parts']);
    for (const img of Object.values(t.images)) expect([img.width, img.height]).toEqual([FIXTURE_SIZE, FIXTURE_SIZE]);
    expect(t.parts.parts.map((p) => p.id)).toEqual(['left', 'right']);
    expect(t.parts.islands.map((i) => [i.name, i.part])).toEqual([['pa', 'left'], ['pb', 'right']]);
    expect(new Set(t.parts.parts.map((p) => p.colour.join(','))).size).toBe(2);
  });

  it('fills the parts mask with one colour per part on a transparent ground and nothing else', () => {
    const parts = t.images['template-parts'];
    const colours = new Map(t.parts.parts.map((p) => [p.colour.join(','), p.id]));
    const seen = new Set<string>();
    for (let y = 0; y < FIXTURE_SIZE; y++) {
      for (let x = 0; x < FIXTURE_SIZE; x++) {
        const [r, g, b, a] = px(parts, x, y);
        if (a === 0) continue;
        expect(a).toBe(255);
        const id = colours.get([r, g, b].join(','));
        expect(id, `${x},${y}`).toBeDefined();
        seen.add(id!);
      }
    }
    expect([...seen].sort()).toEqual(['left', 'right']);
    expect(px(parts, 20, 20).slice(0, 3)).toEqual(t.parts.parts[0].colour);
    expect(px(parts, 66, 20)[3]).toBe(0);
  });

  it('draws the guides in the one guide colour on a transparent ground: outlines and seam marks only', () => {
    const guides = t.images['template-guides'];
    let guide = 0, outside = 0;
    const { labels } = islandLabels(fixtureAsset());
    for (let y = 0; y < FIXTURE_SIZE; y++) {
      for (let x = 0; x < FIXTURE_SIZE; x++) {
        const [r, g, b, a] = px(guides, x, y);
        if (a === 0) continue;
        expect([r, g, b, a]).toEqual([...GUIDE_COLOUR, 255]);
        guide++;
        if (labels[y * FIXTURE_SIZE + x] < 0) outside++;
      }
    }
    expect(GUIDE_COLOUR).toEqual([255, 0, 255]);
    // The outline lies on the islands' edges (inside them); the seam marks reach out into the gap.
    expect(guide).toBeGreaterThan(2 * 2 * (40 + 96) * 2 * 0.8);
    expect(outside).toBeGreaterThan(0);
    expect(px(guides, 30, 60)[3]).toBe(0);
  });

  it('fills each island with its own light colour, outlined, with its name inside', () => {
    const img = t.images['template-islands'];
    const ca = t.parts.islands[0].colour;
    const cb = t.parts.islands[1].colour;
    expect(ca).not.toEqual(cb);
    for (const c of [ca, cb]) expect(Math.min(...c)).toBeGreaterThan(150);
    const inA = new Map<string, number>();
    for (let y = RECT_A[1]; y < RECT_A[3]; y++) for (let x = RECT_A[0]; x < RECT_A[2]; x++) {
      const k = px(img, x, y).slice(0, 3).join(',');
      inA.set(k, (inA.get(k) ?? 0) + 1);
    }
    // Mostly the island colour, with dark outline and lettering.
    expect(inA.get(ca.join(','))! / (40 * 96)).toBeGreaterThan(0.6);
    expect([...inA.keys()].some((k) => k.split(',').every((v) => Number(v) < 80))).toBe(true);
    expect(px(img, 66, 60).slice(0, 3)).toEqual([255, 255, 255]);
  });

  it('draws the previews: the figure in its first pose from the front and the back, the other poses from the front', () => {
    for (const name of ['preview-front', 'preview-back', 'preview-turned'] as const) {
      const img = t.images[name];
      let drawn = 0;
      for (let i = 0; i < img.rgba.length; i += 4) if (img.rgba[i] !== img.rgba[0] || img.rgba[i + 1] !== img.rgba[1]) drawn++;
      expect(drawn, name).toBeGreaterThan(500);
    }
  });

  it('gives byte-identical files for the same asset', async () => {
    const again = templateImages(fixtureAsset());
    for (const [name, img] of Object.entries(t.images)) {
      expect(Buffer.compare(await encodePng(img), await encodePng(again.images[name as keyof typeof t.images])), name).toBe(0);
    }
    expect(JSON.stringify(again.parts)).toBe(JSON.stringify(t.parts));
  });
});

describe('rasterize', () => {
  it('draws the nearer of two overlapping triangles, sampling the texture at nearest', () => {
    const tex = { width: 2, height: 1, rgba: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]) };
    const tri = (z: number, u: number) => ({ positions: new Float32Array([-1, -1, z, 1, -1, z, 0, 1, z]), uvs: new Float32Array([u, 0.5, u, 0.5, u, 0.5]), indices: new Uint32Array([0, 1, 2]) });
    // Seen from the front (+z): the triangle at z 0.5 is nearer than the one at z -0.5.
    const img = rasterize([tri(-0.5, 0.25), tri(0.5, 0.75)], tex, { azimuthDegrees: 0, width: 32, height: 32, scale: 12, centre: [0, 0, 0] }, { background: [0, 0, 0, 0] });
    expect(px(img, 16, 16)).toEqual([0, 0, 255, 255]);
    const back = rasterize([tri(-0.5, 0.25), tri(0.5, 0.75)], tex, { azimuthDegrees: 180, width: 32, height: 32, scale: 12, centre: [0, 0, 0] }, { background: [0, 0, 0, 0] });
    expect(px(back, 16, 16)).toEqual([255, 0, 0, 255]);
    expect(px(img, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  it('places a mesh by a rotation and a translation', () => {
    const m = placeMesh({ positions: new Float32Array([1, 0, 0]), uvs: new Float32Array([0, 0]), indices: new Uint32Array([]) }, [0, 2, 0], [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
    expect([...m.positions].map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 2, -1]);
  });
});

describe('decodePng', () => {
  it('refuses bytes that are not a PNG (a JPEG, garbage) with a named error', async () => {
    const sharp = (await import('sharp')).default;
    const jpeg = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 10, b: 10 } } }).jpeg().toBuffer();
    expect(isPng(jpeg)).toBe(false);
    await expect(decodePng(jpeg)).rejects.toThrow(/not a PNG/);
    await expect(decodePng(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]))).rejects.toThrow(/cannot decode/);
    const png = await encodePng({ width: 1, height: 1, rgba: new Uint8Array([1, 2, 3, 255]) });
    expect(isPng(png)).toBe(true);
    expect((await decodePng(png)).rgba[0]).toBe(1);
  });
});
