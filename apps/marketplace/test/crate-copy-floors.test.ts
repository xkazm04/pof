// Reading floors for the Crate's captions (accessibility, text size): no caption rule may set a size under 13 px,
// whether as a plain size or as the floor of a clamp()/max(). Bullets and body text are held to 14 px on a
// desktop by the measured pass in the lot report; this guard keeps the smallest label from sliding back.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/crate/crate.css', import.meta.url), 'utf8');

describe('crate caption floors', () => {
  it('sets no font size under 13 px', () => {
    const small: string[] = [];
    for (const m of css.matchAll(/font(?:-size)?:[^;}]*?(?:^|[\s:(,])(\d+(?:\.\d+)?)px/g)) {
      // `font:` shorthand carries the size after the weight; take every px literal on a font declaration
      const decl = m[0];
      for (const px of decl.matchAll(/(\d+(?:\.\d+)?)px/g)) if (Number(px[1]) < 13 && !/letter-spacing|line-height/.test(decl)) small.push(decl);
    }
    expect(small).toEqual([]);
  });

  it('keeps the first-run pins honest: labels and statuses start at 13 px', () => {
    expect(css).toContain('font:700 max(13px,.74em)');
    expect(css).toContain('font-size:max(14px,.86em)');
  });
});
