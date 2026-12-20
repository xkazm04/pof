/**
 * The square of world revision 2 after the correction round (Task 12, R48): no square side holds one asset twice (two
 * equal market buildings framed the street mouth behind the figure in char-square), and one restrained group of
 * everyday wares stands at the square's edge, clear of the sightline and of the figure.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGateLog } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { bridgeEndsKit } from '../src/bridgeEnds.ts';
import { SQUARE_OFFSET, planFigures } from '../src/figures.ts';
import { loadKits } from '../src/generate.ts';
import { polygonDistance, segmentDistSq } from '../src/geometry2d.ts';
import { DEFAULT_KITS_ROOT } from '../src/groundSets.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { SQUARE_FIGURE_OFFSET, SQUARE_WARES, planTown } from '../src/townPlan.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { kitShapedAssets } from './kitShapedAssets.ts';

const load = (name: string): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL(`../recipes/${name}.json`, import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error(`${name} does not parse`);
  return r.value;
};

it("keeps the wares' figure clearance on mannequin-square's own offset", () => {
  expect(SQUARE_FIGURE_OFFSET).toBe(SQUARE_OFFSET);
});

it('never puts one asset twice on a square side (kit-shaped stand-ins, the r2 recipe)', () => {
  const r2 = load('trial-1km-r2');
  const plan = planTown(r2, createWorldFn(r2), kitShapedAssets());
  const bySide = new Map<string, string[]>();
  for (const l of plan.lots) {
    if (!l.frontage.startsWith('square-') || l.landmark) continue;
    const side = l.frontage.split('-').slice(0, 2).join('-');
    bySide.set(side, [...(bySide.get(side) ?? []), l.asset]);
  }
  expect([...bySide.values()].flat().length).toBeGreaterThan(4);
  for (const [side, list] of bySide) expect(new Set(list).size, `${side}: ${list.join(', ')}`).toBe(list.length);
});

const KITS_PRESENT = existsSync(DEFAULT_KITS_ROOT);
describe.skipIf(!KITS_PRESENT)(`the square on the kits${KITS_PRESENT ? '' : ` (skipped: the kits root ${DEFAULT_KITS_ROOT} is absent)`}`, async () => {
  const pilot = load('pilot-r2');
  const kit = KITS_PRESENT ? bridgeEndsKit(pilot, await loadKits(DEFAULT_KITS_ROOT, createGateLog())) : [];
  const fn = createWorldFn(pilot);
  const plan = KITS_PRESENT ? planTown(pilot, fn, kit) : undefined;

  it('frames the figure with different buildings: the lots either side of every street mouth on the square differ', () => {
    const sq = plan!.lots.filter((l) => !l.landmark && l.frontage.startsWith('square-'));
    for (const a of sq) {
      for (const b of sq) {
        if (a === b || a.frontage.split('-')[1] !== b.frontage.split('-')[1]) continue;
        expect(a.asset, `${a.frontage} and ${b.frontage}`).not.toBe(b.asset);
      }
    }
  });

  it('sets out one group of at least three different wares against one square building, clear of the sightline and both figures', () => {
    const wares = plan!.props.filter((p) => SQUARE_WARES.includes(p.asset));
    expect(new Set(wares.map((p) => p.lot)).size).toBe(1);
    const group = plan!.props.filter((p) => p.lot === wares[0].lot && (SQUARE_WARES.includes(p.asset) || p.asset === 'Bales'));
    expect(new Set(group.map((p) => p.asset)).size).toBeGreaterThanOrEqual(3);
    expect(group.length).toBeLessThanOrEqual(4);
    expect(plan!.lots[group[0].lot].frontage.startsWith('square-')).toBe(true);
    const lm = plan!.lots[0];
    const lmFront: [number, number] = [(lm.front[0][0] + lm.front[1][0]) / 2, (lm.front[0][1] + lm.front[1][1]) / 2];
    const mill: [number, number] = [plan!.millApproach[0], plan!.millApproach[2]];
    const figures = planFigures(pilot, fn, plan!)!;
    for (const p of group) {
      for (const [x, z] of p.poly) {
        expect(Math.sqrt(segmentDistSq(x, z, mill, lmFront)), `${p.asset} and the sightline`).toBeGreaterThan(3);
        for (const f of figures) expect(Math.hypot(x - f.at[0], z - f.at[1]), `${p.asset} and ${f.id}`).toBeGreaterThan(4);
      }
      for (const l of plan!.lots) expect(polygonDistance(l.poly, p.poly)).toBeGreaterThan(0);
    }
  });
});
