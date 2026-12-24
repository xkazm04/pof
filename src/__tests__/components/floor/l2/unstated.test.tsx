/** What the record pages show for a fact nobody recorded, and where they say that something could not be read. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import Player, { type Trail } from '@/components/floor/l2/graph/Player';
import PipelinePage from '@/components/floor/l2/pipeline';
import TablePage from '@/components/floor/l2/table';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import type { GraphDoc } from '@/lib/floor/model/l2/graph';
import { PipelineSchema } from '@/lib/floor/model/l2/pipeline';
import { TableSchema } from '@/lib/floor/model/l2/table';
import type { FloorL2 } from '@/lib/floor/types';

afterEach(cleanup);

const ctx = (key: string, dir: DeskContext['dir'] = null): DeskContext => ({
  source: {} as DeskContext['source'], gameId: 'pof', room: 'items', page: { gameId: 'pof', key } as FloorL2, dir,
  media: (p) => p, open: vi.fn(), dialog: () => undefined, sources: () => undefined, close: () => undefined,
});
const sheet = (s: object) => render(<TablePage ctx={ctx('a')} item={TableSchema.parse({ kind: 'table', l1: { node: 'n', id: 'a' }, title: 'T', steps: [], sheet: s })} />).container.textContent ?? '';

describe('a sheet with facts nobody recorded', () => {
  it('a faction never calls an unknown discount the list price', () => {
    const t = sheet({ type: 'faction', ladder: [{ tier: 'Friend', trade: true }], moves: [{ action: 'Help' }], members: [] });
    expect(t).toContain('Discount not recorded');
    expect(t).not.toContain('List price');
    expect(t).toContain('1 act has no recorded points.');
    cleanup();
    expect(sheet({ type: 'faction', ladder: [{ tier: 'Friend', trade: true, discountPct: 0, from: 0, to: 9, decayPerDay: 0 }], moves: [], members: [] })).toContain('List price');
  });
  it('a vendor says that a price is not recorded, never that there is none', () => {
    const t = sheet({ type: 'vendor', stock: [{ name: 'Herb' }], rules: [] });
    expect(t).toContain('not recorded');
    expect(t).not.toContain('Dearest');
  });
  it('a loot table says what it does not know and charts the rest as incomplete', () => {
    const t = sheet({ type: 'loot', enemy: 'Rat', rank: 'Minion', base: { odds: [] }, drops: [{ name: 'Tail' }], tables: [{ key: 'a', name: 'Rat', rank: 'Minion' }, { key: 'b', name: 'Bat', rank: 'Minion', dropChance: 20 }] });
    expect(t).toContain('How often a kill drops something is not recorded');
    expect(t).toContain('The chart is incomplete: a share that is not recorded has no bar.');
    expect(t).toContain('1 table has no recorded drop chance and is not drawn, this one among them.');
    expect(t).not.toMatch(/(?<!\d)0%/);
  });
  it('gives the rules of a status effect as text, not as a hover hint', () => {
    const t = sheet({ type: 'status', resist: [{ label: 'Boss', total: 3, unit: 'damage', note: 'Halved against bosses' }], rivals: [{ name: 'Burn', total: 8, perSecond: 2, window: '4 s', stacking: 'Every hit adds one' }] });
    expect(t).toContain('Halved against bosses');
    expect(t).toContain('Every hit adds one');
    expect(document.querySelector('[title]')).toBeNull();
  });
});

const TALK: GraphDoc = {
  entry: 'a', relation: 'own', words: { node: 'line', nodes: 'lines', edge: 'branch', edges: 'branches' },
  nodes: [{ id: 'a', title: 'Halt.', speaker: 'Guard', role: 'entry' }], edges: [], missing: [{ id: 'ab', from: 'a', to: 'b', kind: 'choice', label: 'Run' }],
};
function Talk() { const [t, setT] = useState<Trail>([]); return <Player doc={TALK} trail={t} onTrail={setT} />; }

describe('an answer that leads to a missing line', () => {
  it('says so and keeps the way back', () => {
    render(<Talk />);
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(screen.getByTestId('graph-player').textContent).toContain('This answer leads to a line that is not written.');
    fireEvent.click(screen.getByRole('button', { name: 'Step back' }));
    expect(screen.getByRole('button', { name: 'Run' })).toBeTruthy();
  });
});

describe('a production record whose links could not be read', () => {
  const item = PipelineSchema.parse({ kind: 'pipeline', l1: { node: 'vfx', id: 'v', name: 'V' }, title: 'V', shelf: 'Effect', overview: [], steps: [] });
  const show = (failed?: string) => render(<PipelinePage ctx={ctx('v', { gameId: 'pof', index: {}, entries: [], rooms: {}, ...(failed ? { failed } : {}) })} item={item} />).container.textContent;
  it('says so', () => {
    expect(show('offline')).toContain('The connected records could not be listed just now.');
    cleanup();
    expect(show()).not.toContain('could not be listed');
  });
});
