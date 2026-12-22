/** Rules pages of records with little or nothing written: every section says so, and no figure is made up. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import TablePage from '@/components/floor/l2/table';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { TableSchema } from '@/lib/floor/model/l2/table';
import type { FloorL2 } from '@/lib/floor/types';

afterEach(cleanup);

const ctx: DeskContext = {
  source: {} as DeskContext['source'], gameId: 'pof', room: 'rules', page: { key: 'x' } as FloorL2, dir: null,
  media: (p) => p, open: () => undefined, dialog: () => undefined, sources: () => undefined, close: () => undefined,
};
const show = (title: string, sheet: Record<string, unknown>): string => {
  const item = TableSchema.parse({ kind: 'table', l1: { node: 'rules', id: 'x' }, title, steps: [{ name: 'Economy', state: 'missing', reason: 'Not started.' }], sheet });
  return render(<TablePage ctx={ctx} item={item} />).container.textContent ?? '';
};

describe('a rules record with nothing written', () => {
  it('a status effect says that nobody has designed it', () => {
    expect(show('Burning', { type: 'status', family: 'Debuff' })).toContain('Nobody has written what it does');
  });
  it('a recipe says that no ingredient is chosen, and counts none', () => {
    const t = show('Health Potion', { type: 'recipe', inputs: [] });
    expect(t).toContain('No ingredients are chosen yet');
    expect(t).not.toMatch(/Ingredients0|0Ingredients/);
  });
  it('a faction says that no act moves its standing, without explaining a chart that is not there', () => {
    const t = show('The Ashen Order', { type: 'faction', ladder: [], moves: [], members: [] });
    expect(t).toContain('Nothing is written that raises or lowers it');
    expect(t).not.toContain('Right of the line');
    expect(t).not.toMatch(/0 acts|0 ranks|Ranks0|0Ranks/);
  });
  it('an affix without tiers never names a level that is undefined', () => {
    const t = show('Added damage', { type: 'affix', side: 'prefix', stat: 'Damage', spawnsOn: ['Weapon'], tiers: [] });
    expect(t).toContain('No tiers are written yet');
    expect(t).not.toContain('undefined');
  });
});

describe('an effect among its rivals', () => {
  const rivals = [{ name: 'This effect', here: true, window: '4 s', total: 40, perSecond: 10, stacking: 'Refreshes' }, { name: 'Bleeding', window: '6 s', total: 60, perSecond: 10, stacking: 'Refreshes' }];
  it('is called by its own name, and its resistance by its own damage type', () => {
    const t = show('Poisoned', { type: 'status', damageType: 'Poison', rivals, resist: [{ label: 'Normal', total: 40, unit: 'damage' }] });
    expect(t).not.toContain('Burning');
    expect(t).toContain('Poisonedover 4 s');
    expect(t).toContain('After poison resistance');
  });
});

describe('a currency that breaks even', () => {
  it('says so, and never calls the player 0 gold richer', () => {
    const flow = { at: 'At level 10', sources: [{ name: 'Kills', perHour: 50, why: 'w' }], sinks: [{ name: 'Repairs', perHour: 50, why: 'w' }], inTotal: 50, outTotal: 50, net: 0, imbalancePct: 0 };
    const t = show('Gold', { type: 'currency', flow });
    expect(t).toContain('ends the hour with as much gold as it began');
    expect(t).not.toContain('richer');
  });
});

describe('the tables of a rules page', () => {
  it('have a name and column headers a screen reader can say', () => {
    show('The Order', { type: 'faction', ladder: [], moves: [], members: [{ name: 'Mira', role: 'Envoy', post: 'Gate' }] });
    const table = screen.getByRole('table', { name: 'Members' });
    expect([...table.querySelectorAll('th')].map((h) => h.textContent)).toEqual(['Name', 'Role', 'Where']);
  });
});

describe('one of a thing on a rules page', () => {
  it('is counted in the singular', () => {
    const t = show('The Order', { type: 'faction', ladder: [{ tier: 'Neutral', from: 0, to: 10, trade: true, discountPct: 0, decayPerDay: 1 }], moves: [{ action: 'Help them', delta: 5 }], members: [] });
    expect(t).toContain('1 rank, in points');
    expect(t).toContain('1 act');
    expect(t).toContain('1 point a day');
    expect(t).not.toMatch(/\b1 (ranks|acts|points)\b/);
  });
});

describe('a loot table with one of each', () => {
  it('counts them in the singular', () => {
    const t = show('Grunt', {
      type: 'loot', enemy: 'Grunt', rank: 'Minion', base: { dropChance: 1, odds: [] }, drops: [{ name: 'Rusty key', pct: 100, ref: { kind: 'item', key: 'k' } }],
      tables: [{ key: 'x', name: 'Grunt', rank: 'Minion', dropChance: 1, top: 0 }],
    });
    expect(t).toContain('1 item, from the written list of drops');
    expect(t).toContain('about 1 item in 100 kills');
    expect(t).not.toMatch(/\b1 (items|tables|kills|drops)\b/);
  });
});

describe('a price rule without an explanation', () => {
  it('is not followed by a colon and nothing', () => {
    const t = show('The Merchant', { type: 'vendor', stock: [], rules: [{ label: 'Tax', value: '5%' }, { label: 'Haggle', value: '10%', note: 'Once a visit.' }] });
    expect(t).toContain('Haggle: Once a visit.');
    expect(t).not.toContain('Tax:');
  });
});

describe('one tier, one tick, one check, one second', () => {
  it('are said in the singular', () => {
    const affix = show('of Haste', { type: 'affix', side: 'suffix', stat: 'Speed', unit: '%', tiers: [{ name: 'I', opensAt: 1, min: 1, max: 2, weight: 1 }], spawnsOn: [] });
    expect(affix).toContain('1 of 1 tier can roll');
    const recipe = show('Oil', { type: 'recipe', inputs: [], station: { name: 'Bench', seconds: 1 } });
    expect(recipe).toContain('Takes 1 second.');
    const status = show('Burning', { type: 'status', duration: 1, period: 1, tick: { amount: 5, count: 1, perSecond: 5, total: 5, basis: 'By design.' }, checks: ['it burns once'], engine: [{ label: 'Length', design: '1 s', built: '2 s' }] });
    expect(status).toContain('1 check, not run yet');
    expect(document.querySelector('[data-role="curve"] [role="img"]')?.getAttribute('aria-label')).toBe('1 tick of 5 damage, 5 in all');
  });
});

describe('the engine table of a status effect', () => {
  it('has a name, and scrolls by itself where the page is narrow', () => {
    show('Burning', { type: 'status', engine: [{ label: 'Length', design: '1 s', built: '2 s' }] });
    const table = document.querySelector('[data-role="engine"] table');
    expect(table?.getAttribute('aria-label')).toBe('Design against the engine');
    expect(table?.parentElement?.className).toMatch(/scrollX/);
  });
});

describe('a rules page whose connected records could not be listed', () => {
  it('says so instead of showing a record connected to nothing', () => {
    const item = TableSchema.parse({ kind: 'table', l1: { node: 'rules', id: 'x' }, title: 'The Order', steps: [], sheet: { type: 'faction', ladder: [], moves: [], members: [] } });
    const dir = { gameId: 'pof', index: {}, entries: [], rooms: {}, failed: 'offline' } as DeskContext['dir'];
    expect(render(<TablePage ctx={{ ...ctx, dir }} item={item} />).container.textContent).toContain('could not be listed just now');
    cleanup();
    expect(render(<TablePage ctx={ctx} item={item} />).container.textContent).not.toContain('could not be listed');
  });
});
