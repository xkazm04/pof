/**
 * The mannequin's committed source assets (phase 3, Task 11 rulings 8 to 10): the template in
 * `standard/trials/phase3/mannequin/` is what the figure gives today (a test that fails when it drifts), the
 * placeholder costume is versioned with its hash and the template's, passes the validator and is what the code makes;
 * the validator refuses artwork off the mannequin's layout.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { costumeTemplate, decodePng, encodePng, GUIDE_COLOUR, padIslands, templateImages, validateCostume, type RawImage } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { loft } from '../src/loft.ts';
import { PLACEHOLDER_DATE } from '../src/mannequinCli.ts';
import { COSTUMES_DIR, MANNEQUIN_DIR, mannequinPaintAsset, PLACEHOLDER_COLOURS, placeholderCostume, sha256Hex, templatePixelsSha256, type CostumeMeta } from '../src/mannequinTemplate.ts';
import { fullCanvas, lettered, merged, modelLike, rotated, shifted, woven } from './costumeArt.ts';

const asset = mannequinPaintAsset();
const template = costumeTemplate(asset);
const read = (p: string): Uint8Array => new Uint8Array(readFileSync(p));

describe('the committed template', () => {
  const t = templateImages(asset);

  it('holds the six images and the parts table, and they are what the figure gives today', async () => {
    expect(Object.keys(t.images).sort()).toEqual(['preview-back', 'preview-carry', 'preview-front', 'template-guides', 'template-islands', 'template-parts']);
    for (const [name, img] of Object.entries(t.images)) {
      const committed = await decodePng(read(join(MANNEQUIN_DIR, `${name}.png`)));
      expect([committed.width, committed.height], name).toEqual([1024, 1024]);
      // Pixels, not bytes: a PNG encoder update must not count as drift. Run `npm run trial:world -- template
      // --asset mannequin --out standard/trials/phase3/mannequin` after changing the figure.
      expect(Buffer.compare(Buffer.from(committed.rgba), Buffer.from(img.rgba)), `${name}.png drifted from the figure`).toBe(0);
    }
    expect(JSON.parse(readFileSync(join(MANNEQUIN_DIR, 'template-parts.json'), 'utf8'))).toEqual(t.parts);
  });

  it('gives byte-identical files for the same figure', async () => {
    const again = templateImages(mannequinPaintAsset());
    for (const [name, img] of Object.entries(t.images)) {
      expect(Buffer.compare(await encodePng(img), await encodePng(again.images[name as keyof typeof t.images])), name).toBe(0);
    }
  });
});

describe('the placeholder costume', () => {
  const png = read(join(COSTUMES_DIR, 'placeholder.png'));
  const meta = JSON.parse(readFileSync(join(COSTUMES_DIR, 'placeholder.json'), 'utf8')) as CostumeMeta;

  it('is versioned beside its metadata: its own hash, the template it was made against, made by code', async () => {
    expect(Object.keys(meta).sort()).toEqual(['date', 'generatedBy', 'id', 'prompt', 'sha256', 'templateSha256']);
    expect(meta.id).toBe('placeholder');
    expect(meta.sha256).toBe(sha256Hex(png));
    // The binding is to the template's pixels, not its file's bytes: a PNG encoder update must not orphan every costume.
    expect(meta.templateSha256).toBe(await templatePixelsSha256(MANNEQUIN_DIR));
    const parts = await decodePng(read(join(MANNEQUIN_DIR, 'template-parts.png')));
    expect(meta.templateSha256).toBe(sha256Hex(parts.rgba));
    expect(meta.generatedBy).toBe('placeholder');
    expect(meta.date).toBe(PLACEHOLDER_DATE);
  });

  it('is what the code makes, and passes the validator', async () => {
    const committed = await decodePng(png);
    expect(Buffer.compare(Buffer.from(committed.rgba), Buffer.from(placeholderCostume().rgba))).toBe(0);
    expect(validateCostume(committed, template)).toEqual({ ok: true, problems: [] });
  });

  it('is padded without healing any island pixel, so the cooked texture is the plain nearest-island flood it always was', () => {
    const art = placeholderCostume();
    const padded = padIslands(art, template);
    let changed = 0;
    for (let i = 0; i < template.labels.length; i++) {
      if (template.labels[i] < 0) continue;
      for (let c = 0; c < 4; c++) if (padded.rgba[i * 4 + c] !== art.rgba[i * 4 + c]) { changed++; break; }
    }
    expect(changed).toBe(0);
  });

  it('names a colour for every island', () => {
    expect(Object.keys(PLACEHOLDER_COLOURS).sort()).toEqual(asset.islands.map((i) => i.name).sort());
  });
});

describe('the validator on the mannequin\'s layout', () => {
  const base = placeholderCostume();
  const copy = (): RawImage => ({ width: base.width, height: base.height, rgba: base.rgba.slice() });

  it('refuses the islands template itself: every island unpainted', () => {
    const r = validateCostume(templateImages(asset).images['template-islands'], template);
    expect(r.ok).toBe(false);
    expect(r.problems.filter((p) => p.startsWith('unpainted: ')).length).toBe(asset.islands.length);
  });

  it('refuses the placeholder painted 24 px off the layout', () => {
    const img = copy();
    const S = img.width;
    for (let y = 0; y < S; y++) for (let x = S - 1; x >= 0; x--) img.rgba.set(x >= 24 ? base.rgba.subarray((y * S + x - 24) * 4, (y * S + x - 24) * 4 + 4) : [255, 255, 255, 255], (y * S + x) * 4);
    const r = validateCostume(img, template);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => p.startsWith('off-layout: island '))).toBe(true);
  });

  it('refuses the placeholder with the seam guides left on it', () => {
    const img = copy();
    const guides = templateImages(asset).images['template-guides'];
    for (let i = 0; i < guides.rgba.length; i += 4) if (guides.rgba[i + 3] > 0) img.rgba.set([...GUIDE_COLOUR, 255], i);
    const r = validateCostume(img, template);
    expect(r.problems).toEqual([expect.stringMatching(/^guide: /)]);
  });

  it('accepts the placeholder bled 6 px into the gaps', () => {
    const img = copy();
    const S = img.width;
    for (let i = 0; i < S * S; i++) {
      if (template.labels[i] >= 0 || template.distance[i] > 6) continue;
      // The colour of the island it bleeds from.
      const k = template.nearest[i];
      img.rgba.set([...PLACEHOLDER_COLOURS[asset.islands[k].name], 255], i * 4);
    }
    expect(validateCostume(img, template).ok).toBe(true);
  });
});

describe('the validator against what an image model returns (fix round 1)', () => {
  const base = placeholderCostume();
  const good = modelLike(base, template, 4);
  const refusedBy = (img: RawImage, rule: RegExp): void => {
    const r = validateCostume(img, template);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => rule.test(p)), r.problems.slice(0, 4).join(' | ')).toBe(true);
  };

  it('accepts a good job: off-white noisy ground, anti-aliased edges, pieces 4 px larger or smaller, brushwork', () => {
    expect(validateCostume(good, template)).toEqual({ ok: true, problems: [] });
    // Six pixels larger or smaller too.
    expect(validateCostume(modelLike(base, template, 6), template).problems).toEqual([]);
  });

  it('refuses a full-canvas painting: one colour, a smooth wash, a detailed weave', () => {
    for (const kind of ['uniform', 'wash', 'detailed'] as const) refusedBy(fullCanvas(kind), /^off-layout: /);
  });

  it('refuses pieces moved by 24 px or more in any direction', () => {
    for (const [dx, dy] of [[24, 0], [0, 24], [-24, 0], [0, -24], [24, 24], [40, 0], [0, -40]]) refusedBy(shifted(good, dx, dy), /^(off-layout|short): /);
  });

  it('refuses pieces rearranged (the layout turned half a turn) or merged across the gaps', () => {
    refusedBy(rotated(good), /^(off-layout|short|unpainted): /);
    refusedBy(merged(good, template, 16), /^off-layout: /);
  });

  it('refuses a piece left in its flat template colour', () => {
    const img = { ...good, rgba: good.rgba.slice() };
    const c = templateImages(asset).parts.islands[3].colour;
    for (let i = 0; i < template.labels.length; i++) if (template.labels[i] === 3) img.rgba.set([...c, 255], i * 4);
    refusedBy(img, new RegExp(`^unpainted: island ${asset.islands[3].name} `));
  });

  it('refuses the lettering and arrows left visible, naming the islands, but not on a piece as dark as the ink', () => {
    const r = validateCostume(lettered(good, template), template);
    expect(r.ok).toBe(false);
    const named = r.problems.filter((p) => p.startsWith('marks: ')).map((p) => /island (\S+)/.exec(p)![1]);
    expect(named).toEqual(expect.arrayContaining(['shirt-front', 'apron', 'face', 'sack-front']));
    // The boots are painted near the ink's darkness: lettering there cannot be seen and is not judged.
    expect(named).not.toContain('boot-l-out');
  });
});

describe('the validator on pale costumes and on real artwork (fix round 2)', () => {
  const names = asset.islands.map((i) => i.name);
  const at = (...n: string[]): Set<number> => new Set(n.map((x) => names.indexOf(x)));
  const FLOUR: [number, number, number] = [244, 240, 232], LINEN: [number, number, number] = [232, 224, 208], CREAM: [number, number, number] = [236, 226, 196];
  const pale = placeholderCostume({
    ...PLACEHOLDER_COLOURS, 'shirt-front': FLOUR, 'shirt-back': FLOUR, 'sleeve-l': LINEN, 'sleeve-r': LINEN, 'cuff-l': LINEN, 'cuff-r': LINEN,
    'sack-front': CREAM, 'sack-back': CREAM,
  });

  it('accepts a flour-white shirt and linen sleeves with weave and shading, and a flat cream sack, on an image model\'s ground', () => {
    const img = woven(modelLike(pale, template, 4), template, at('shirt-front', 'shirt-back', 'sleeve-l', 'sleeve-r', 'cuff-l', 'cuff-r'));
    expect(validateCostume(img, template)).toEqual({ ok: true, problems: [] });
  });

  it('holds every installed costume as a valid source asset: its file\'s hash, the committed template\'s, and the validator', async () => {
    const ids = readdirSync(COSTUMES_DIR).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)).sort();
    // The two real costumes an image model painted, and the placeholder made by code.
    expect(ids).toEqual(expect.arrayContaining(['miller-indigo', 'miller-linen', 'placeholder']));
    const templateSha = await templatePixelsSha256(MANNEQUIN_DIR);
    for (const id of ids) {
      const png = read(join(COSTUMES_DIR, `${id}.png`));
      const meta = JSON.parse(readFileSync(join(COSTUMES_DIR, `${id}.json`), 'utf8')) as CostumeMeta;
      expect(meta.id, id).toBe(id);
      expect(meta.sha256, `${id}.png was changed after it was installed`).toBe(sha256Hex(png));
      expect(meta.templateSha256, id).toBe(templateSha);
      expect(validateCostume(await decodePng(png), template), id).toEqual({ ok: true, problems: [] });
    }
  });

});

describe('loft', () => {
  it('refuses a spec that would not close', () => {
    const rings = [{ at: 0, w: 0, d: 0 }, { at: 1, w: 1, d: 1 }, { at: 2, w: 0, d: 0 }];
    const islands = [{ name: 'a', part: 'p', start: 0, count: 4 }];
    expect(() => loft({ axis: 'y', sides: 4, rings, bands: [{ from: 0, to: 1, islands }] })).toThrow(/not at the last ring/);
    expect(() => loft({ axis: 'y', sides: 4, rings: rings.slice(1), bands: [{ from: 0, to: 1, islands }] })).toThrow(/poles/);
    expect(() => loft({ axis: 'y', sides: 4, rings, bands: [{ from: 0, to: 2, islands: [{ ...islands[0], count: 3 }] }] })).toThrow(/once around/);
    expect(loft({ axis: 'y', sides: 4, rings, bands: [{ from: 0, to: 2, islands }] }).indices.length).toBe(8 * 3);
  });
});
