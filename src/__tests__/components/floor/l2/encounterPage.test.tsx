/** The encounter page: what its plan, its threat and its sentences claim about an arena. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Plan } from '@/components/floor/l2/encounter/Plan';
import { doorway, place } from '@/components/floor/l2/encounter/geometry';
import { Threat } from '@/components/floor/l2/encounter/Waves';
import type { Arena, Wave } from '@/lib/floor/model/l2/encounter';

afterEach(cleanup);
afterEach(() => vi.unstubAllGlobals());

const wave = (over: Partial<Wave> = {}): Wave => ({ n: 1, count: 3, enemy: 'Grunt', spots: [[0, 8], [3, 8], [-3, 8]], ...over });
const arena = (over: Partial<Arena> = {}): Arena => ({ sideM: 20, cover: [{ at: [5, 5], wideM: 1 }], holds: [], hazards: [], waves: [wave()], strikes: [], ...over });

describe('the plan of an arena', () => {
  const door = (entrance: [number, number]) => {
    const { container } = render(<Plan arena={arena({ entrance })} />);
    const at = /translate\(([\d.]+) ([\d.]+)\)/.exec(container.querySelector('svg[role="img"] [data-role="entrance"]')?.getAttribute('transform') ?? '');
    const label = container.querySelector('svg[role="img"]')?.getAttribute('aria-label');
    cleanup();
    return { at: at ? [Number(at[1]), Number(at[2])] : undefined, label };
  };
  it('draws the entrance where it is, not always on the north wall', () => {
    const xy = place(20);
    for (const [p, wall] of [[[0, 10], 'north'], [[4, -10], 'south'], [[10, 2], 'east'], [[-10, -3], 'west']] as const) {
      const d = door([p[0], p[1]]);
      expect(d.at).toEqual(xy([p[0], p[1]]));
      expect(d.label).toContain(`entrance on the ${wall} side`);
    }
    // A point behind the wall is drawn on the wall.
    expect(doorway(20, [0, -14])).toEqual({ wall: 'south', at: [0, -10] });
  });
  it('carries no stray number as its tooltip', () => {
    const { container } = render(<Plan arena={arena({ entrance: [0, -10] })} />);
    expect([...container.querySelectorAll('svg[role="img"] title')].map((t) => t.textContent)).toEqual([]);
  });
  it('explains only the marks that are on it', () => {
    const { container } = render(<Plan arena={arena({ cover: [], waves: [] })} />);
    expect(container.querySelectorAll('li').length).toBe(0);
    cleanup();
    const full = render(<Plan arena={arena()} />);
    expect([...full.container.querySelectorAll('li')].map((x) => x.textContent)).toEqual(['Enemy, in order', 'Pillar']);
  });
  it('counts no enemies it does not know in its note on sides', () => {
    const two = wave({ count: 2, spots: [], sides: [{ key: 'N', label: 'North', spots: [[0, 8], [3, 8]] }] });
    const { container } = render(<Plan arena={arena({ waves: [two] })} />);
    expect(container.textContent).toContain('Each run draws one side.');
    expect(container.textContent).not.toContain('The three');
  });
});

describe('the threat of an arena against its band', () => {
  const budget = (softest: number, hardest: number) => ({ parts: [{ label: 'Wave 1', value: 100 }], score: 100, target: 100, low: 90, high: 110, softest, hardest });
  const said = (softest: number, hardest: number) => { const t = render(<Threat b={budget(softest, hardest)} />).container.textContent; cleanup(); return t; };
  it('warns of a draw above the band as of one below it', () => {
    expect(said(95, 130)).toContain('The hardest draw goes above the band.');
    expect(said(95, 130)).not.toContain('falls below');
    expect(said(80, 105)).toContain('The softest draw falls below the band.');
    expect(said(80, 130)).toContain('The softest draw falls below the band and the hardest goes above it.');
    expect(said(95, 105)).not.toContain('the band.');
  });
});
