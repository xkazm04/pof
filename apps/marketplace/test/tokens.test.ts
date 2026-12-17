// src/tokens.ts mirrors the colour custom properties of src/tokens.css, both ways.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COLORS, INKS, rgba01 } from '@m/tokens';

const css = fs.readFileSync(fileURLToPath(new URL('../src/tokens.css', import.meta.url)), 'utf8');
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

/** `--name: #hex;` declarations (colour tokens only; layout tokens and gradients are skipped). */
const cssColors = new Map(
  [...css.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)].map((m) => [m[1]!, m[2]!.toLowerCase()]),
);

describe('tokens.ts agrees with tokens.css', () => {
  it('every COLORS entry is a CSS variable with the same value', () => {
    for (const [k, v] of Object.entries(COLORS)) expect(cssColors.get(`--${kebab(k)}`), k).toBe(v);
  });

  it('every INKS entry is a --c-<hex> variable with the same value', () => {
    for (const [k, v] of Object.entries(INKS)) {
      expect(v).toBe(`#${k}`);
      expect(cssColors.get(`--c-${k}`), k).toBe(v);
    }
  });

  it('every colour variable in tokens.css is in tokens.ts', () => {
    const ts = new Set([...Object.keys(COLORS).map((k) => `--${kebab(k)}`), ...Object.keys(INKS).map((k) => `--c-${k}`)]);
    expect([...cssColors.keys()].filter((name) => !ts.has(name))).toEqual([]);
    expect(cssColors.size).toBe(Object.keys(COLORS).length + Object.keys(INKS).length);
  });

  it('the palette is the shelf palette', () => {
    expect(COLORS).toMatchObject({ paper: '#f8f6ec', ink: '#0c0c0b', red: '#ff3c18', yellow: '#ecff09' });
  });

  it('rgba01 reads every token form', () => {
    expect(rgba01(COLORS.red)).toEqual([1, 60 / 255, 24 / 255, 1]);
    expect(rgba01(INKS.fff2)).toEqual([1, 1, 1, 0x22 / 255]);
    expect(rgba01(INKS['000'])).toEqual([0, 0, 0, 1]);
    expect(() => rgba01('red')).toThrow();
  });
});
