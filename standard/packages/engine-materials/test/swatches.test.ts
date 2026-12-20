/**
 * The swatch sheet (see `swatchSheet.ts`). The gate renders a small one and checks it is a picture of two different
 * looks. The sheet a person looks at is written only with `POF_TRIAL_SWATCHES=<file.png>`, so the gate writes no file.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { renderSwatchSheet } from './swatchSheet.ts';

const TARGET = process.env.POF_TRIAL_SWATCHES;

describe('the swatch sheet', () => {
  it('draws both looks: twelve columns, five rows a look (the last the architecture), and the two halves are different pictures', () => {
    const sheet = renderSwatchSheet(12);
    expect(sheet.width).toBe(12 * 16);
    expect(sheet.height % 2).toBe(0);
    expect(sheet.rgb).toHaveLength(sheet.width * sheet.height * 3);
    expect(sheet.labels).toHaveLength(102);
    expect(sheet.labels[0].text).toBe('realistic-v1: plaster sun');
    expect(sheet.labels[48].text).toBe('realistic-v1: L corner, the shaded side');
    expect(sheet.labels[51].text).toBe('stylised-v1: plaster sun');
    const half = sheet.rgb.length / 2;
    let different = 0;
    for (let i = 0; i < half; i++) if (Math.abs(sheet.rgb[i] - sheet.rgb[half + i]) > 6) different++;
    expect(different / half).toBeGreaterThan(0.2);
    // Nothing is left unpainted: the sky fills what the spheres do not.
    let black = 0;
    for (let i = 0; i < sheet.rgb.length; i += 3) if (sheet.rgb[i] + sheet.rgb[i + 1] + sheet.rgb[i + 2] === 0) black++;
    expect(black).toBe(0);
  });

  it('writes the sheet a person looks at', async (ctx) => {
    if (!TARGET) ctx.skip('writes a picture: set POF_TRIAL_SWATCHES=<file.png> to render the swatch sheet');
    const sheet = renderSwatchSheet(96);
    const text = sheet.labels
      .map((l) => `<text x="${l.x}" y="${l.y}" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#fff" stroke="#000" stroke-width="2.5" paint-order="stroke">${l.text}</text>`)
      .join('');
    const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sheet.width}" height="${sheet.height}">${text}</svg>`);
    mkdirSync(dirname(TARGET as string), { recursive: true });
    await sharp(Buffer.from(sheet.rgb), { raw: { width: sheet.width, height: sheet.height, channels: 3 } })
      .composite([{ input: overlay }])
      .png()
      .toFile(TARGET as string);
    const written = await sharp(TARGET as string).metadata();
    expect(written.width).toBe(sheet.width);
    expect(written.height).toBe(sheet.height);
    // The same sheet in greyscale, beside it: the stylised look should be recognisable without its colour.
    const grey = (TARGET as string).replace(/\.png$/i, '') + '-grey.png';
    await sharp(TARGET as string).greyscale().png().toFile(grey);
  }, 180_000);
});
