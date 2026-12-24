/** Rows, cards and blocks that can be pointed at: the marks a page draws, choosing by press and by keyboard, Esc. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import PipelinePage from '@/components/floor/l2/pipeline';
import TablePage from '@/components/floor/l2/table';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';
import { TableSchema, type TableItem } from '@/lib/floor/model/l2/table';
import { partsOfPage, partValue } from '@/lib/floor/parts';
import { PART_PARAM, withPart } from '@/lib/floor/url';

beforeEach(() => {
  thoughtMemory.forget();
  window.history.replaceState(null, '', '/?g=pof&at=props/pipeline:props.lamp');
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
});
afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); });

const own = {
  kind: 'pipeline', title: 'Street lamp', shelf: 'Prop', l1: { node: 'props', id: 'lamp', name: 'Street lamp' }, sources: [],
  overview: [
    { t: 'facts', title: 'In short', rows: [{ label: 'Height', text: '4 m' }, { label: 'Light', text: 'warm' }] },
    { t: 'figures', items: [{ label: 'Cost', value: 12 }, { label: 'Weight', value: 80 }] },
    { t: 'table', title: 'Variants', columns: ['Name', 'Price'], rows: [['Old', '1'], ['New', '2'], ['New', '3']] },
    { t: 'cards', title: 'Notes', items: [{ name: 'Glass' }] },
    { t: 'files', title: 'Files', items: [{ path: 'art/lamp.glb', name: 'lamp.glb', kind: 'file' }] },
  ],
  steps: [{ name: 'Model', state: 'partial', blocks: [{ t: 'list', title: 'To do', items: ['Bevel the post'] }] }],
} as unknown as PipelineItem;

const ctxOf = (item: unknown) => ({ gameId: 'pof', dir: null, page: { kind: (item as { kind: string }).kind, key: 'x', gameId: 'pof', item }, open: vi.fn(), dialog: vi.fn(), media: (p: string) => p }) as unknown as DeskContext;
const chosen = () => new URLSearchParams(window.location.search).get(PART_PARAM);
const marked = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-part]')].map((x) => x.dataset.part!);
const el = (c: HTMLElement, value: string) => c.querySelector<HTMLElement>(`[data-part="${value}"]`)!;
const key = (k: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key: k });

describe('a production sheet of a game\u2019s own record', () => {
  it('marks every row, card and titled block with a part the server knows', () => {
    const { container: c } = render(<PipelinePage ctx={ctxOf(own)} item={own} />);
    const known = new Set(partsOfPage(own).map(partValue));
    expect(marked(c).filter((m) => !known.has(m))).toEqual([]);
    expect(marked(c)).toEqual(expect.arrayContaining(['block:overview/In short', 'row:overview/In short/Light', 'row:overview/figures/Weight', 'row:overview/Variants/Old', 'row:overview/Variants/New #2', 'card:overview/Notes/Glass', 'row:overview/Files/art/lamp.glb']));
    expect(partsOfPage(own).find((p) => p.id === 'overview/Variants/Old')).toMatchObject({ name: 'row \u201COld\u201D of Variants', detail: 'In the record itself, block \u201CVariants\u201D. Name: Old; Price: 1' });
    expect(partsOfPage(own).filter((p) => p.positional).map((p) => p.id)).toEqual(['overview/Variants/New #1', 'overview/Variants/New #2']);
  });

  it('chooses by a press and lets go again; selected text and controls are left alone', () => {
    const { container: c } = render(<PipelinePage ctx={ctxOf(own)} item={own} />);
    const before = window.history.length;
    const row = el(c, 'row:overview/In short/Light');
    fireEvent.click(row.querySelector('dd')!);
    expect(chosen()).toBe('row:overview/In short/Light');
    expect(row.hasAttribute('data-chosen')).toBe(true);
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(screen.getByText('row \u201CLight\u201D of In short')).toBeTruthy();
    expect(window.history.length).toBe(before);
    fireEvent.click(row);
    expect(chosen()).toBeNull();

    const get = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => 'warm' } as Selection);
    fireEvent.click(row);
    get.mockRestore();
    expect(chosen()).toBeNull();
    fireEvent.click(c.querySelector('[data-role="step-rail"] button')!);
    expect(chosen()).toBeNull();
  });

  it('is one Tab stop, walked by arrows; Enter chooses and Esc takes the choice out first', () => {
    const { container: c } = render(<PipelinePage ctx={ctxOf(own)} item={own} />);
    const stops = () => [...c.querySelectorAll<HTMLElement>('[data-part]')].filter((x) => x.tabIndex === 0);
    expect(stops()).toHaveLength(1);
    act(() => stops()[0].focus());
    key('ArrowDown');
    expect((document.activeElement as HTMLElement).dataset.part).toBe('row:overview/In short/Height');
    key('Enter');
    expect(chosen()).toBe('row:overview/In short/Height');
    expect(stops()).toEqual([document.activeElement]);
    key('Escape');
    expect(chosen()).toBeNull();
  });

  it('keeps the choice from a link, drops it with the step, and Esc clears it before leaving the step', () => {
    window.history.replaceState(null, '', `/?g=pof&at=props/pipeline:props.lamp&step=model&${PART_PARAM}=row:model/To do/Bevel the post`);
    const { container: c } = render(<PipelinePage ctx={ctxOf(own)} item={own} />);
    expect(el(c, 'row:model/To do/Bevel the post').hasAttribute('data-chosen')).toBe(true);
    key('Escape');
    expect(chosen()).toBeNull();
    expect(window.location.search).toContain('step=model');
    fireEvent.click(el(c, 'row:model/To do/Bevel the post'));
    fireEvent.click(c.querySelector('[data-walk="-1"]')!);
    expect(window.location.search).not.toContain('step=');
    expect(chosen()).toBeNull();
  });

  it('goes with a thought, and says when the link names something that is gone', () => {
    thoughtMemory.change('pof', { canHand: true });
    thoughtMemory.look('pof', { room: 'props', roomName: 'Props', id: 'lamp', name: 'Street lamp', open: [], page: { kind: 'pipeline', key: 'props.lamp' }, steps: ['Model'], parts: partsOfPage(own) });
    window.history.replaceState(null, '', `/${withPart('?g=pof', 'row:overview/In short/Gone')}`);
    render(<PipelinePage ctx={ctxOf(own)} item={own} />);
    expect(screen.getByText('The row this link names is not in this record now.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear the choice' }));
    fireEvent.click(document.querySelector('[data-part="card:overview/Notes/Glass"]')!);
    fireEvent.click(screen.getByRole('button', { name: 'Tell an agent about this card' }));
    expect(thoughtMemory.of('pof').records?.part).toEqual({ type: 'card', id: 'overview/Notes/Glass', name: 'card \u201CGlass\u201D of Notes' });
  });
});

const sheet = (x: object): TableItem => TableSchema.parse({ kind: 'table', l1: { node: 'n', id: 'a' }, title: 'T', steps: [], sheet: x });
const who = { name: 'Vael', role: 'Smith' };
/** One sheet of every type, with something in every list; how many marks each draws. */
const SHEETS: [TableItem, number][] = [
  [sheet({ type: 'affix', side: 'prefix', stat: 'Damage', spawnsOn: ['Weapon'], tiers: [{ name: 'T1', opensAt: 1, min: 1, max: 2, weight: 1 }] }), 1],
  [sheet({ type: 'loot', enemy: 'Grunt', rank: 'Minion', base: { dropChance: 30, odds: [{ name: 'Rare', pct: 10 }] }, drops: [{ name: 'Sword', ref: { kind: 'weapon', key: 's' }, pct: 5 }, { name: 'Cap', pct: 1 }],
    classes: [{ name: 'Gear', pct: 40 }], perHour: { kills: 10, items: 3, lines: [{ name: 'Gold', value: 2 }] }, tables: [] }), 5],
  [sheet({ type: 'recipe', inputs: [{ name: 'Iron', qty: 2, what: 'Ore' }], output: { name: 'Blade', qty: 1 }, station: { name: 'Anvil' } }), 3],
  [sheet({ type: 'currency', flow: { at: 'Level 5', sources: [{ name: 'Kills', perHour: 5 }], sinks: [{ name: 'Repairs', perHour: 3 }], inTotal: 5, outTotal: 3, net: 2, imbalancePct: 40 }, orbs: [{ name: 'Orb', effect: 'Rerolls', weight: 1 }] }), 3],
  [sheet({ type: 'vendor', stock: [{ name: 'Flask', list: 4 }], rules: [{ label: 'Markup', value: '20%' }], standing: [{ tier: 'Friend', trade: false, prices: [] }] }), 3],
  [sheet({ type: 'faction', ladder: [{ tier: 'Neutral', from: -1, to: 1 }, { tier: 'Friend', from: 2, to: 9 }], moves: [{ action: 'Help', delta: 1 }], members: [who] }), 3],
  [sheet({ type: 'status', does: [{ label: 'Slows', value: '20%' }], engine: [{ label: 'Ticks', design: '1', built: '2' }], resist: [{ label: 'Boss', total: 3, unit: 'damage' }],
    rivals: [{ name: 'Bleed', total: 4, perSecond: 1, window: '4 s', stacking: 'No' }], checks: ['It ticks'] }), 5],
];

describe('the built-in table sheets', () => {
  it.each(SHEETS.map(([item, n]) => [item.sheet.type, item, n] as const))('%s: every list is marked with parts the server knows', (_type, item, n) => {
    const { container: c } = render(<TablePage ctx={ctxOf(item)} item={item} />);
    const known = new Set(partsOfPage(item).map(partValue));
    expect(marked(c).filter((m) => !known.has(m))).toEqual([]);
    expect(marked(c)).toHaveLength(n);
  });

  it('a row that opens something keeps its link on the name, and the rest of the row chooses', () => {
    const ctx = ctxOf(SHEETS[1][0]);
    const { container: c } = render(<TablePage ctx={ctx} item={SHEETS[1][0]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sword' }));
    expect(ctx.open).toHaveBeenCalledWith('weapon', 's');
    expect(chosen()).toBeNull();
    fireEvent.click(el(c, 'row:drops/Sword'));
    expect(chosen()).toBe('row:drops/Sword');
  });

  it('a link that names a rank opens on it', () => {
    window.history.replaceState(null, '', `/?g=pof&${PART_PARAM}=row:ranks/Friend`);
    const { container: c } = render(<TablePage ctx={ctxOf(SHEETS[5][0])} item={SHEETS[5][0]} />);
    expect(el(c, 'row:ranks/Friend').hasAttribute('data-chosen')).toBe(true);
  });
});
