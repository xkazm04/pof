/** The encounter page: what its plan, its threat and its sentences claim about an arena. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { cleanup, render } from '@testing-library/react';
import { fixtureSource } from '@/components/floor/data/floorSource';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { AchievementPage } from '@/components/floor/l2/StoryPagesAchievement';
import EnemyPage from '@/components/floor/l2/enemy';
import EncounterPage from '@/components/floor/l2/encounter';
import { Weapons } from '@/components/floor/l2/encounter/Combo';
import { Plan } from '@/components/floor/l2/encounter/Plan';
import { doorway, place } from '@/components/floor/l2/encounter/geometry';
import { Threat, Waves } from '@/components/floor/l2/encounter/Waves';
import type { Arena, Combo, EncounterItem, Wave } from '@/lib/floor/model/l2/encounter';
import type { EnemyItem } from '@/lib/floor/model/l2/enemy';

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

describe('a count of one', () => {
  const ctx = (item: object, key: string) => ({ source: fixtureSource, gameId: 'g', room: 'r', page: { gameId: 'g', key, item } as DeskContext['page'], dir: null, media: (p: string) => p, open: vi.fn(), dialog: vi.fn(), sources: vi.fn(), close: vi.fn() }) as unknown as DeskContext;
  const words = (el: ReactElement) => { const t = render(el).container.textContent ?? ''; cleanup(); return t; };
  const wrong = /(?:^|[^\d.,])1 (?:waves|pillars|ways|different runs|chains|other chains|other enemies|beats|items|sounds|parts|mixes|times|enemies|Grunts)/;
  it('reads as one thing on the encounter page', () => {
    const base = { kind: 'encounter', l1: { node: 'r', id: 'a', name: 'Yard' }, title: 'Yard', steps: [] };
    const one = { ...base, arena: arena({ waves: [wave({ count: 1, spots: [[0, 8]] })], varies: [{ name: 'Edge', ways: 1 }], runs: 1 }) } as unknown as EncounterItem;
    const page = words(<EncounterPage ctx={ctx(one, 'a')} item={one} />);
    expect(page).toContain('1 pillar for cover');
    expect(page).toContain('1 Grunt comes in one wave.');
    expect(page).not.toMatch(wrong);
    const field = ['a', 'b'].map((id, i) => ({ id, name: id, weapon: 'Axe', seconds: 1 + i, damagePerS: 10 + i, strikes: 1 }));
    const chain = { ...base, combo: { weapon: 'Axe', strikes: ['Chop'], seconds: 1, damagePerS: 10, figures: [], field, findings: [] } } as unknown as EncounterItem;
    const combo = words(<EncounterPage ctx={ctx(chain, 'a')} item={chain} />);
    expect(combo).toContain('1 other chain');
    expect(combo).not.toMatch(wrong);
  });
  it('reads as one thing on the enemy and achievement pages', () => {
    const enemy = { kind: 'enemy', l1: { node: 'r', id: 'e', name: 'Grunt' }, title: 'Grunt', attacks: [], figures: [{ key: 'hp', label: 'Health', value: 10, others: [{ id: 'e', name: 'Grunt', value: 10 }, { id: 'f', name: 'Boss', value: 20 }] }] } as unknown as EnemyItem;
    expect(words(<EnemyPage ctx={ctx(enemy, 'e')} item={enemy} />)).toMatch(/1 other enemy(?!s)/);
    const first = { kind: 'achievement', l1: { node: 'r', id: 'x', name: 'First' }, title: 'First', sources: [], record: { id: 'x', trigger: 'boss_killed', goal: 1 } } as unknown as Parameters<typeof AchievementPage>[0]['item'];
    const page = words(<AchievementPage ctx={ctx(first, 'x')} item={first} />);
    expect(page).toContain('once');
    expect(page).not.toMatch(wrong);
  });
});

describe('a worst case is not read as a measurement', () => {
  it('says once, in the text, what the damage of the waves assumes', () => {
    const waves = [wave({ hurtPerS: 40, deadlyAfterS: 9 }), wave({ n: 2, hurtPerS: 60, deadlyAfterS: 6 })];
    const page = (a: Arena) => { const r = render(<Waves arena={a} canOpen={() => false} onOpen={vi.fn()} />); const out = { text: r.container.textContent ?? '', titles: r.container.querySelectorAll('dl [title]').length }; cleanup(); return out; };
    const { text, titles } = page(arena({ waves, playerLife: 380 }));
    expect(text.match(/every enemy of the wave is in reach/g)?.length).toBe(1);
    expect(text).toContain('a player with 380 life who avoids nothing');
    expect(titles).toBe(0);
    expect(page(arena()).text).not.toContain('At worst');
  });
});

describe('the middle chain of each weapon', () => {
  it('is a tidy number, and draws no broken bar when nothing does damage', () => {
    const field = (v: number[]) => v.map((damagePerS, i) => ({ id: `c${i}`, name: `c${i}`, weapon: 'Axe', seconds: 1, damagePerS, strikes: 1 }));
    const draw = (v: number[]) => { const { container } = render(<Weapons c={{ weapon: 'Axe', field: field(v) } as unknown as Combo} />); const out = [container.querySelector('dd')?.textContent, container.querySelector('i')?.style.width]; cleanup(); return out; };
    expect(draw([12.3, 12.4])).toEqual(['12.4', '100%']);
    expect(draw([10, 20])).toEqual(['15', '100%']);
    expect(draw([0, 0])).toEqual(['0', '0%']);
  });
});
