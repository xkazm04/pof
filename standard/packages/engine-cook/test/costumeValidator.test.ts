/**
 * The costume validator and the island padding (phase 3, Task 11 ruling 9): artwork that fills its islands passes,
 * also when it bleeds a few pixels over their edges; artwork that leaves an island unpainted, leaves the guide colour
 * visible, lies off the layout or has the wrong size is refused with named problems; the cook's padding floods the
 * gaps from the nearest island.
 */
import { describe, expect, it } from 'vitest';
import {
  BLEED_MARGIN, GUIDE_COLOUR, costumeTemplate, padIslands, templateImages, validateCostume, type RawImage,
} from '../src/index.ts';
import { FIXTURE_SIZE, RECT_A, RECT_B, fixtureAsset } from './paintFixture.ts';

const S = FIXTURE_SIZE;
const template = costumeTemplate(fixtureAsset());

function blank(size = S, c: [number, number, number, number] = [255, 255, 255, 255]): RawImage {
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) rgba.set(c, i * 4);
  return { width: size, height: size, rgba };
}
function fill(img: RawImage, r: readonly number[], c: readonly number[], grow = 0, shift = 0): void {
  for (let y = Math.max(0, r[1] - grow); y < Math.min(img.height, r[3] + grow); y++) {
    for (let x = Math.max(0, r[0] - grow + shift); x < Math.min(img.width, r[2] + grow + shift); x++) img.rgba.set([...c, 255].slice(0, 4), (y * img.width + x) * 4);
  }
}
/** Islands painted in two costume colours with a darker edge and a stripe (some strong edges inside). */
function painted(o: { grow?: number; shift?: number } = {}): RawImage {
  const img = blank();
  for (const [r, c] of [[RECT_A, [120, 80, 50]], [RECT_B, [70, 90, 120]]] as const) {
    fill(img, r, c, o.grow ?? 0, o.shift ?? 0);
    fill(img, [r[0] + 4, r[1] + 30, r[2] - 4, r[1] + 34], [20, 20, 20], 0, o.shift ?? 0);
  }
  return img;
}

describe('validateCostume', () => {
  it('passes artwork that fills its islands', () => {
    expect(validateCostume(painted(), template)).toEqual({ ok: true, problems: [] });
  });

  it('accepts paint that bleeds a few pixels over the islands\' edges', () => {
    expect(BLEED_MARGIN).toBe(8);
    expect(validateCostume(painted({ grow: 5 }), template).ok).toBe(true);
  });

  it('refuses a wrong size, and checks nothing else', () => {
    const r = validateCostume(blank(64), template);
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([expect.stringMatching(/^size: the artwork is 64 x 64, the template 128 x 128/)]);
  });

  it('refuses an island left at the template\'s flat island colour, or transparent, naming it', () => {
    const img = painted();
    const t = templateImages(fixtureAsset());
    fill(img, RECT_B, t.parts.islands[1].colour);
    const r = validateCostume(img, template);
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([expect.stringMatching(/^unpainted: island panel-b /)]);
    const clear = painted();
    fill(clear, RECT_A, [0, 0, 0, 0].slice(0, 3));
    for (let y = RECT_A[1]; y < RECT_A[3]; y++) for (let x = RECT_A[0]; x < RECT_A[2]; x++) clear.rgba[(y * S + x) * 4 + 3] = 0;
    expect(validateCostume(clear, template).problems).toEqual([expect.stringMatching(/^unpainted: island panel-a /)]);
  });

  it('refuses artwork that leaves the guide colour visible', () => {
    const img = painted();
    // The guide outline left on island A's edges.
    for (let y = RECT_A[1]; y < RECT_A[3]; y++) for (const x of [RECT_A[0], RECT_A[0] + 1, RECT_A[2] - 2, RECT_A[2] - 1]) img.rgba.set(GUIDE_COLOUR, (y * S + x) * 4);
    const r = validateCostume(img, template);
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([expect.stringMatching(/^guide: /)]);
  });

  it('refuses paint that misses the layout, naming the islands whose paint lies outside them', () => {
    const r = validateCostume(painted({ shift: 20 }), template);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => /^off-layout: island panel-b /.test(p))).toBe(true);
    expect(r.problems.every((p) => /^(off-layout|unpainted): /.test(p))).toBe(true);
  });

  it('refuses strong edges in the gaps beyond the bleed margin', () => {
    const img = painted();
    // A busy pattern painted all over the gap between the islands and the border.
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (template.distance[y * S + x] <= BLEED_MARGIN) continue;
      const v = (x >> 1) % 2 === (y >> 1) % 2 ? 0 : 255;
      img.rgba.set([v, v, v, 255], (y * S + x) * 4);
    }
    const r = validateCostume(img, template);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => /^off-layout: .*strong edges/.test(p))).toBe(true);
  });
});

describe('padIslands', () => {
  it('keeps every island pixel and floods every other pixel from the nearest island', () => {
    const art = painted({ grow: 3 });
    const out = padIslands(art, template);
    expect(out).not.toBe(art);
    for (let i = 0; i < S * S; i++) {
      const o = out.rgba.subarray(i * 4, i * 4 + 4);
      if (template.labels[i] >= 0) expect([...o]).toEqual([...art.rgba.subarray(i * 4, i * 4 + 4)]);
      else expect(o[3]).toBe(255);
    }
    // Left of island A takes A's colour, right of B takes B's, and nothing white is left.
    expect([...out.rgba.subarray((60 * S + 2) * 4, (60 * S + 2) * 4 + 3)]).toEqual([120, 80, 50]);
    expect([...out.rgba.subarray((60 * S + 125) * 4, (60 * S + 125) * 4 + 3)]).toEqual([70, 90, 120]);
    for (let i = 0; i < S * S; i++) expect(out.rgba[i * 4] === 255 && out.rgba[i * 4 + 1] === 255 && out.rgba[i * 4 + 2] === 255).toBe(false);
  });
});
