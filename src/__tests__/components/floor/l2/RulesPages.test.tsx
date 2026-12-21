/** The `item` and `table` surfaces: what the reader can do and what the page never claims. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ItemPage from '@/components/floor/l2/item';
import TablePage from '@/components/floor/l2/table';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { ItemSchema } from '@/lib/floor/model/l2/item';
import { TableSchema } from '@/lib/floor/model/l2/table';
import type { FloorL2 } from '@/lib/floor/types';

afterEach(cleanup);

const open = vi.fn();
const ctx = (key: string): DeskContext => ({
  source: {} as DeskContext['source'], gameId: 'pof', room: 'items', page: { key } as FloorL2, dir: null,
  media: (p) => p, open, dialog: () => undefined, sources: () => undefined, close: () => undefined,
});
const step = { name: 'Economy', state: 'missing' as const, reason: 'Not started. This step decides its price.' };

const affix = TableSchema.parse({
  kind: 'table', l1: { node: 'affixes', id: 'a' }, title: 'Added damage', steps: [step],
  sheet: { type: 'affix', side: 'prefix', stat: 'Damage', spawnsOn: ['Weapon'], tiers: [{ name: 'T2', opensAt: 1, min: 1, max: 2, weight: 300 }, { name: 'T1', opensAt: 20, min: 5, max: 9, weight: 100 }] },
});

describe('affix sheet', () => {
  it('works out the odds of the open tiers for the chosen item level', () => {
    render(<TablePage ctx={ctx('a')} item={affix} />);
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '5' } });
    const row = (n: string) => screen.getByText(n).closest('li') as HTMLElement;
    expect(row('T2').textContent).toContain('100%');
    expect(row('T1').textContent).toContain('Closed');
    fireEvent.change(slider, { target: { value: '25' } });
    expect(row('T2').textContent).toContain('75%');
    expect(row('T1').textContent).toContain('25%');
  });
});

describe('a curse', () => {
  it('signs both ends of a range and calls the far end the worst roll', () => {
    const curse = TableSchema.parse({ ...affix, title: 'Armour (curse)', sheet: { ...affix.sheet, lowers: true, unit: '%', tiers: [{ name: 'Rusted', opensAt: 1, min: 25, max: 50, weight: 1 }] } });
    const { container } = render(<TablePage ctx={ctx('a')} item={curse} />);
    expect(container.textContent).toContain('\u221225% to \u221250%');
    expect(container.textContent).toContain('Worst roll');
    expect(container.textContent).not.toContain('Best roll');
  });
});

describe('loot sheet', () => {
  const loot = TableSchema.parse({
    kind: 'table', l1: { node: 'loot-tables', id: 'lt' }, title: 'Grunt loot', steps: [step],
    sheet: { type: 'loot', enemy: 'Grunt', rank: 'Minion', base: { dropChance: 30, odds: [{ name: 'Common', pct: 90 }, { name: 'Rare', pct: 10 }] }, tables: [{ key: 'lt', name: 'Grunt', rank: 'Minion', dropChance: 30, top: 0 }, { key: 'b', name: 'Bat', rank: 'Minion', dropChance: 20, top: 0 }] },
  });
  it('prints expected drops per 100 kills and says when no item is chosen', () => {
    const { container } = render(<TablePage ctx={ctx('lt')} item={loot} />);
    expect(container.textContent).toContain('27 in 100 kills');
    expect(container.textContent).toContain('3 in 100 kills');
    expect(container.textContent).toContain('Nobody has chosen the items yet');
    fireEvent.click(screen.getByRole('button', { name: 'Bat, 20% drop chance' }));
    expect(open).toHaveBeenCalledWith('table', 'b');
  });
});

describe('item page', () => {
  const item = ItemSchema.parse({
    kind: 'item', l1: { node: 'items', id: 'i' }, title: 'War Greaves', type: 'Armor', slot: 'Greaves', steps: [step],
    tooltip: { basis: 'catalog', name: 'War Greaves', typeLine: 'Rare Greaves', lines: [{ role: 'base', text: 'Armour 44' }] },
    peers: {
      scope: 'Greaves', count: 2, words: [],
      stats: [
        { label: 'Armour', value: 44, shown: '44', rank: 1, of: 2, min: 20, max: 44, median: 32, points: [{ key: 'j', name: 'Leggings', value: 20 }, { key: 'i', name: 'War Greaves', value: 44 }] },
        { label: 'Price', value: 5, shown: '5', rank: 2, of: 2, min: 5, max: 9, median: 7, points: [{ key: 'i', name: 'War Greaves', value: 5 }, { key: 'j', name: 'Leggings', value: 9 }] },
      ],
    },
  });
  it('says who wrote the tooltip, ranks instead of a percentile, and switches the figure', () => {
    const { container } = render(<ItemPage ctx={ctx('i')} item={item} />);
    expect(container.textContent).toContain('Nobody has written the final tooltip yet');
    expect(container.textContent).toContain('Highest of 2');
    expect(container.textContent).not.toMatch(/percentile/i);
    fireEvent.click(screen.getByRole('button', { name: /Price/ }));
    expect(screen.getByRole('list', { name: 'Price of every greaves' })).toBeTruthy();
    const bars = within(screen.getByRole('list', { name: 'Price of every greaves' })).getAllByRole('listitem');
    expect(bars[0].textContent).toContain('Leggings');
  });
  it('counts older work as started, as the room does, and says it is not counted', () => {
    const older = { name: 'Attributes', state: 'partial' as const, reason: 'The design is written.', extra: true };
    const { container } = render(<ItemPage ctx={ctx('i')} item={{ ...item, state: 'partial', steps: [step, older] }} />);
    const status = container.querySelector('[data-role="record-status"]')?.textContent ?? '';
    expect(status).toContain('Partial');
    expect(status).toContain('0 of 1 steps done, 1 older one not counted');
    expect(status).toContain('Next: Economy.');
  });
  it('lists what is still to decide in words, not as unknowns', () => {
    const { container } = render(<ItemPage ctx={ctx('i')} item={item} />);
    expect(container.textContent).toContain('Decides its price.');
    expect(container.textContent).not.toMatch(/unknown/i);
  });
});
