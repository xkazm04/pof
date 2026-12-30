/** 100 x 100: choosing redraws no cell it does not have to, and the time of it. Also the real layer, three cells in turn. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

const drawn = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/components/floor/combat/shade', async (real) => {
  const { cellLook } = await real<typeof import('@/components/floor/combat/shade')>();
  return { cellLook: (...a: Parameters<typeof cellLook>) => { drawn.n++; return cellLook(...a); } };
});
// The lists beside the grid shade their few lines the same way; only the grid is counted here.
vi.mock('@/components/floor/combat/Line', () => ({ Line: () => null }));

import { forgetCombatViews } from '@/components/floor/combat/session';
import { bigCombat } from './bigCombat';
import { at, cell, click, mountLab } from './mapRoom';

beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=combat-lab'); });
afterEach(() => { cleanup(); forgetCombatViews(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });

describe('the Combat lab at size', () => {
  it('draws 100 x 100 and redraws no cell when one is chosen', async () => {
    drawn.n = 0;
    const t0 = performance.now();
    const c = await mountLab(bigCombat(100, 100));
    const mounted = performance.now() - t0;
    expect(c.querySelectorAll('[role="gridcell"]')).toHaveLength(10000);
    const first = drawn.n;
    expect(first).toBeGreaterThanOrEqual(10000);
    const times: number[] = [];
    for (const [r, col] of [[3, 4], [50, 50], [99, 99]] as const) {
      const t = performance.now();
      await click(cell(c, r, col));
      times.push(performance.now() - t - 25);
      expect(cell(c, r, col).getAttribute('aria-current')).toBe('true');
      expect(at()).toContain('combat-lab/pair:');
    }
    expect(drawn.n).toBe(first);
    process.stdout.write(`combat 100x100 (jsdom): mount ${Math.round(mounted)} ms, choosing ${times.map((x) => Math.round(x)).join(', ')} ms\n`);
  }, 120000);

  it('chooses three cells in turn with no error', async () => {
    const error = vi.spyOn(console, 'error');
    const c = await mountLab(bigCombat(18, 12));
    for (const [r, col] of [[0, 0], [5, 7], [17, 11]] as const) {
      await click(cell(c, r, col));
      expect(c.querySelector('[data-role="combat-pair"]')).not.toBeNull();
    }
    expect(error).not.toHaveBeenCalled();
  });
});
