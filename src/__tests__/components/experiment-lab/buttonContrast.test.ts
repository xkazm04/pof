/** White text on the experiment page's green buttons, computed from Tailwind's own palette (AA needs 4.5:1). */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(process.cwd(), 'src/components/experiment-lab');
const palette = readFileSync(createRequire(import.meta.url).resolve('tailwindcss/theme.css'), 'utf8');

/** The contrast of white on a Tailwind colour, by way of oklch and linear sRGB. */
function onWhiteText(name: string): number {
  const m = palette.match(new RegExp(`--color-${name}: oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)\\)`));
  if (!m) throw new Error(`no ${name} in Tailwind's palette`);
  const L = Number(m[1]) / 100, C = Number(m[2]), h = (Number(m[3]) * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s].map((v) => Math.min(1, Math.max(0, v)));
  return 1.05 / (0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] + 0.05);
}

describe('experiment page buttons', () => {
  it('knows a colour that is too light', () => { expect(onWhiteText('emerald-600')).toBeLessThan(4.5); });

  it('white text on a coloured button reads at 4.5:1 or better', () => {
    const pairs = readdirSync(DIR).filter((f) => f.endsWith('.tsx')).flatMap((f) => readFileSync(join(DIR, f), 'utf8').match(/(["'`])[^"'`]*\btext-white\b[^"'`]*\1/g) ?? [])
      .map((c) => c.match(/\bbg-([a-z]+-\d{2,3})\b/)?.[1]).filter((c): c is string => !!c);
    expect(pairs.length).toBeGreaterThanOrEqual(4);
    expect([...new Set(pairs)].filter((c) => onWhiteText(c) < 4.5)).toEqual([]);
  });
});
