/**
 * The river banks of world revision 2 after the correction round (Task 12, R48): with water the plain ground weights
 * near the river are broken up by grass tongues, gravel patches and a few stony spots the rock clusters read; the
 * height is untouched and a recipe without water keeps every weight it had.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { stonyWeight } from '../src/rockClusters.ts';
import { createWorldFn, GROUND_MATERIALS } from '../src/worldFn.ts';

const load = (name: string): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL(`../recipes/${name}.json`, import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error(`${name} does not parse`);
  return r.value;
};
const WET = load('trial-1km-r2');
const DRY: Recipe = (() => {
  const { water: _w, ...rest } = WET;
  return rest;
})();
const wet = createWorldFn(WET);
const dry = createWorldFn(DRY);
const W = wet.river.waterHalfWidth;

/** The dominant material every metre along the river, at `off` metres beyond the water's edge on `side`. */
function line(fn: typeof wet, off: number, side: number): number[] {
  const out: number[] = [];
  for (let s = -400; s <= 400; s += 1) {
    const c = fn.river.centre(s), d = fn.river.direction(s);
    const x = c[0] - d[1] * side * (W + off), z = c[1] + d[0] * side * (W + off);
    if (Math.abs(x) > 500 || Math.abs(z) > 500) {
      out.push(-1);
      continue;
    }
    const w = fn.weights(x, z);
    out.push(w.indexOf(Math.max(...w)));
  }
  return out;
}
const GRASS = GROUND_MATERIALS.indexOf('grass');

describe('the river banks with water', () => {
  const OFFS = [1, 3, 6, 10, 15, 20];
  const longestBand = (fn: typeof wet): number => {
    let most = 0;
    for (const off of OFFS) {
      for (const side of [-1, 1]) {
        let run = 0, prev = -2;
        for (const m of line(fn, off, side)) {
          run = m === prev && m !== GRASS && m >= 0 ? run + 1 : 1;
          prev = m;
          most = Math.max(most, run);
        }
      }
    }
    return most;
  };

  it('breaks the bands: no soil, gravel or sand band runs 80 m along the river (395 m before, 60 m after)', () => {
    expect(longestBand(dry)).toBeGreaterThan(300);
    expect(longestBand(wet)).toBeLessThan(80);
  });

  it('mixes grass, soil and gravel near the water, each at least a tenth of the bank, and a few stony spots for rock groups', () => {
    const share = new Map<number, number>();
    let n = 0;
    for (const off of OFFS) for (const side of [-1, 1]) for (const m of line(wet, off, side)) if (m >= 0) { share.set(m, (share.get(m) ?? 0) + 1); n++; }
    for (const name of ['grass', 'soil', 'wash'] as const) expect(share.get(GROUND_MATERIALS.indexOf(name))! / n, name).toBeGreaterThan(0.1);
    const stone = (share.get(GROUND_MATERIALS.indexOf('stone')) ?? 0) / n;
    expect(stone).toBeGreaterThan(0.005);
    expect(stone).toBeLessThan(0.06);
    // The rock clusters keep centres by the stony weight: somewhere on the banks it is high.
    let stony = 0;
    for (let s = -400; s <= 400; s += 2) {
      const c = wet.river.centre(s), d = wet.river.direction(s);
      for (const off of OFFS) stony = Math.max(stony, stonyWeight(wet, c[0] - d[1] * (W + off), c[1] + d[0] * (W + off)));
    }
    expect(stony).toBeGreaterThan(0.8);
  });

  it('leaves the height alone, and every weight away from the banks', () => {
    for (let k = 0; k < 400; k++) {
      const x = -500 + ((k * 389) % 1000), z = -500 + ((k * 613) % 1000);
      expect(wet.height(x, z)).toBe(dry.height(x, z));
      const r = Math.abs(wet.river.across(x, z));
      if (r > wet.river.bankHalfWidth + 0.45 * 2 * wet.river.bankHalfWidth + 200) expect([...wet.weights(x, z)]).toEqual([...dry.weights(x, z)]);
    }
  });
});
