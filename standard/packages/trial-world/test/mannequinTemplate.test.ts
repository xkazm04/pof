/**
 * The mannequin's committed source assets (phase 3, Task 11 rulings 8 to 10): the template in
 * `standard/trials/phase3/mannequin/` is what the figure gives today (a test that fails when it drifts), the
 * placeholder costume is versioned with its hash and the template's, passes the validator and is what the code makes;
 * the validator refuses artwork off the mannequin's layout.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { costumeTemplate, decodePng, encodePng, GUIDE_COLOUR, templateImages, validateCostume, type RawImage } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { loft } from '../src/loft.ts';
import { PLACEHOLDER_DATE } from '../src/mannequinCli.ts';
import { COSTUMES_DIR, MANNEQUIN_DIR, mannequinPaintAsset, PLACEHOLDER_COLOURS, placeholderCostume, sha256Hex, type CostumeMeta } from '../src/mannequinTemplate.ts';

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

  it('is versioned beside its metadata: its own hash, the template it was made against, made by code', () => {
    expect(Object.keys(meta).sort()).toEqual(['date', 'generatedBy', 'id', 'prompt', 'sha256', 'templateSha256']);
    expect(meta.id).toBe('placeholder');
    expect(meta.sha256).toBe(sha256Hex(png));
    expect(meta.templateSha256).toBe(sha256Hex(read(join(MANNEQUIN_DIR, 'template-parts.png'))));
    expect(meta.generatedBy).toBe('placeholder');
    expect(meta.date).toBe(PLACEHOLDER_DATE);
  });

  it('is what the code makes, and passes the validator', async () => {
    const committed = await decodePng(png);
    expect(Buffer.compare(Buffer.from(committed.rgba), Buffer.from(placeholderCostume().rgba))).toBe(0);
    expect(validateCostume(committed, template)).toEqual({ ok: true, problems: [] });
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
