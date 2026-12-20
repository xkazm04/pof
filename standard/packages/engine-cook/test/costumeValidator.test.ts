/**
 * The costume validator and the island padding (phase 3, Task 11 ruling 9): artwork that fills its islands passes,
 * also when it bleeds a few pixels over their edges; artwork that leaves an island unpainted, leaves the guide colour
 * visible, lies off the layout or has the wrong size is refused with named problems; the cook's padding floods the
 * gaps from the nearest island.
 */
import { describe, expect, it } from 'vitest';
import {
  BLEED_MARGIN, GUIDE_COLOUR, costumeTemplate, measureCostume, padIslands, templateImages, validateCostume, type RawImage,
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
    expect(r.problems).toEqual([expect.stringMatching(/^unpainted: island pb /)]);
    const clear = painted();
    fill(clear, RECT_A, [0, 0, 0, 0].slice(0, 3));
    for (let y = RECT_A[1]; y < RECT_A[3]; y++) for (let x = RECT_A[0]; x < RECT_A[2]; x++) clear.rgba[(y * S + x) * 4 + 3] = 0;
    expect(validateCostume(clear, template).problems).toEqual([expect.stringMatching(/^unpainted: island pa /)]);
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
    expect(r.problems.some((p) => /^off-layout: island pb /.test(p))).toBe(true);
    expect(r.problems.every((p) => /^(off-layout|unpainted|short): /.test(p))).toBe(true);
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

/* -- fix round 1: the gate between an image model's output and the cooked world */

/** `painted()` with an image model's ground: 245..255 with a warm cast and a little noise, deterministic. */
function modelGround(img: RawImage): RawImage {
  let s = 12345;
  const rnd = (): number => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < S * S; i++) {
    if (template.labels[i] >= 0) continue;
    const o = i * 4;
    if (img.rgba[o] !== 255 || img.rgba[o + 1] !== 255 || img.rgba[o + 2] !== 255) continue;
    const v = 247 + Math.floor(rnd() * 8);
    img.rgba.set([v, v - 2, v - 6, 255], o);
  }
  return img;
}

describe('validateCostume: the ground between the islands', () => {
  it('accepts an image model\'s ground: off-white, a warm cast, noise', () => {
    expect(validateCostume(modelGround(painted({ grow: 3 })), template)).toEqual({ ok: true, problems: [] });
  });

  it('refuses a full-canvas fill of one colour, and a smooth wash, that ignore the layout', () => {
    const uniform = blank(S, [150, 120, 90, 255]);
    const r = validateCostume(uniform, template);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => /^off-layout: .*ground/.test(p))).toBe(true);
    const wash = blank();
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) wash.rgba.set([120 + x / 2, 100 + y / 3, 80, 255], (y * S + x) * 4);
    const w = validateCostume(wash, template);
    expect(w.ok).toBe(false);
    expect(w.problems.some((p) => /^off-layout: .*ground/.test(p))).toBe(true);
  });
});

describe('validateCostume: the template\'s own marks', () => {
  it('refuses lettering and arrows left in the artwork, naming the island', () => {
    const img = painted();
    for (let i = 0; i < S * S; i++) if (template.marks[i]) img.rgba.set([30, 30, 30, 255], i * 4);
    const r = validateCostume(img, template);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => /^marks: island pa /.test(p))).toBe(true);
    expect(r.problems.some((p) => /^marks: island pb /.test(p))).toBe(true);
  });

  it('accepts a dark line that crosses where a label was', () => {
    const img = painted();
    let first = -1;
    for (let i = 0; i < S * S && first < 0; i++) if (template.marks[i] && template.labels[i] === 0) first = i;
    const y = Math.floor(first / S) + 3;
    fill(img, [RECT_A[0] + 2, y, RECT_A[2] - 2, y + 2], [20, 20, 20]);
    expect(validateCostume(img, template).problems.filter((p) => p.startsWith('marks: '))).toEqual([]);
  });

  it('knows where the marks are: inside the islands, a small share of each', () => {
    let a = 0;
    for (let i = 0; i < S * S; i++) if (template.marks[i]) {
      expect(template.labels[i]).toBeGreaterThanOrEqual(0);
      a++;
    }
    expect(a).toBeGreaterThan(50);
  });
});

describe('validateCostume and padIslands: paint that falls short of an island\'s edge', () => {
  /** `painted()` with island A's paint stopping `by` pixels inside its edge (the ground there). */
  const short = (by: number): RawImage => {
    const img = painted();
    for (let i = 0; i < S * S; i++) if (template.labels[i] === 0 && template.depth[i] <= by) img.rgba.set([255, 255, 255, 255], i * 4);
    return img;
  };

  it('accepts paint up to a few pixels short, and the padding fills those pixels from the island', () => {
    const img = short(4);
    expect(validateCostume(img, template).ok).toBe(true);
    const out = padIslands(img, template);
    for (let i = 0; i < S * S; i++) {
      if (template.labels[i] !== 0 || template.depth[i] > 4) continue;
      expect([...out.rgba.subarray(i * 4, i * 4 + 3)]).not.toEqual([255, 255, 255]);
    }
  });

  it('refuses paint that stops well inside an island\'s edge, naming it', () => {
    const r = validateCostume(short(12), template);
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual(expect.arrayContaining([expect.stringMatching(/^short: island pa /)]));
  });
});

/* -- fix round 2: pale paint is not ground; the marks are judged by their shape */

/** The ground an image model leaves: off-white with a warm cast and a little noise (+-2). */
const GROUND: [number, number, number] = [250, 247, 240];
function onModelGround(img: RawImage): RawImage {
  let s = 99;
  const rnd = (): number => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < S * S; i++) {
    if (template.labels[i] >= 0) continue;
    const d = Math.floor(rnd() * 5) - 2;
    img.rgba.set([GROUND[0] + d, GROUND[1] + d, GROUND[2] + d, 255], i * 4);
  }
  return img;
}
/** Island A repainted by `at(x, y)`. */
function repaintA(img: RawImage, at: (x: number, y: number) => number[]): RawImage {
  for (let y = RECT_A[1]; y < RECT_A[3]; y++) for (let x = RECT_A[0]; x < RECT_A[2]; x++) img.rgba.set([...at(x, y), 255], (y * S + x) * 4);
  return img;
}
const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
/** A fine dark grid: 2 px lines every 8 px both ways (about 44 % of the piece). */
const grid = (x: number, y: number): boolean => x % 8 < 2 || y % 8 < 2;

describe('validateCostume: pale paint is not the ground (fix round 2)', () => {
  it('accepts a pale linen piece with weave and shading, edge to edge', () => {
    const img = onModelGround(repaintA(painted(), (x, y) => {
      const w = ((x >> 1) + (y >> 1)) % 2 === 0 ? 9 : -9, sh = -0.15 * (y - RECT_A[1]);
      return [clamp(234 + w + sh), clamp(226 + w + sh), clamp(210 + w + sh)];
    }));
    expect(validateCostume(img, template)).toEqual({ ok: true, problems: [] });
  });

  it('accepts a flat cream piece', () => {
    expect(validateCostume(onModelGround(repaintA(painted(), () => [238, 228, 200])), template).problems).toEqual([]);
  });

  it('accepts a flat pure white piece on an off-white ground: its blue channel stands 15 above the ground\'s', () => {
    expect(validateCostume(onModelGround(repaintA(painted(), () => [255, 255, 255])), template).problems).toEqual([]);
  });

  it('refuses a piece painted flat in the ground\'s own colour, saying it cannot be told from unpainted', () => {
    const r = validateCostume(onModelGround(repaintA(painted(), () => GROUND)), template);
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual(expect.arrayContaining([expect.stringMatching(/^short: island pa .*cannot be told from the unpainted ground/)]));
  });

  it('reports what each rule measured', () => {
    const m = measureCostume(onModelGround(painted()), template);
    expect(m.groundShare).toBe(1);
    expect(m.islandsLikeGround).toBe(0);
    expect(m.islands.map((i) => i.name)).toEqual(['pa', 'pb']);
    for (const i of m.islands) expect(i).toMatchObject({ unpainted: 0, ring: 0, short: 0 });
  });
});

describe('validateCostume: the marks rule judges shape (fix round 2)', () => {
  it('accepts a fine dark grid over a piece: as dark beside the lettering as on it', () => {
    const img = repaintA(painted(), (x, y) => (grid(x, y) ? [40, 30, 20] : [200, 170, 130]));
    expect(validateCostume(img, template).problems.filter((p) => p.startsWith('marks: '))).toEqual([]);
  });

  it('refuses lettering left on a piece with that grid', () => {
    const img = repaintA(painted(), (x, y) => (grid(x, y) ? [40, 30, 20] : [200, 170, 130]));
    for (let i = 0; i < S * S; i++) if (template.marks[i] && template.labels[i] === 0) img.rgba.set([25, 25, 25, 255], i * 4);
    expect(validateCostume(img, template).problems).toEqual(expect.arrayContaining([expect.stringMatching(/^marks: island pa /)]));
  });
});
