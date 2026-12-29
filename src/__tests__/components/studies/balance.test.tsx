import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StudiesRoom } from '@/components/studies/StudiesRoom';
import Page from '@/components/studies/balance/Page';
import { study } from '@/lib/studies/balance/study';
import type { StudyPageProps, StudyWorld } from '@/lib/studies/world';

function fixture(size: number): StudyWorld {
  return {
    game: 'game', title: 'The game', now: '2026-12-29', nodes: [], edges: [], lost: [], history: [],
    collections: [{ id: 'gear', label: 'Gear' }, { id: 'armor', label: 'Armor' }],
    records: Array.from({ length: size }, (_, i) => {
      const id = String(i + 1).padStart(4, '0');
      return {
        node: id, id, name: 'Gear ' + id, collection: 'gear', category: i < 2 ? 'light' : 'heavy',
        data: { gain: i === 4 ? 100 : 10, cost: i + 1, level: i === 5 ? 2 : i + 1 },
        tags: [], parts: {}, createdAt: '', updatedAt: '', by: '',
        ...(i === 0 || i === 4 ? { href: '/?g=game&at=weapons/weapon:' + id } : {}),
      };
    }),
  };
}

function props(world: StudyWorld, search = ''): StudyPageProps {
  const query = new URLSearchParams(search);
  return { gameId: world.game, data: study(world, query), query, busy: false, ask: vi.fn() };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows how to supply numbers for an empty or one-record collection', () => {
  const view = render(<Page {...props(fixture(0))} />);
  expect(screen.getByRole('status').textContent).toContain('No numeric fields in any collection');
  expect(screen.getByRole('status').textContent).toContain('data');
  view.rerender(<Page {...props(fixture(1))} />);
  expect(screen.getByRole('status').textContent).toContain('at least two records');
  view.rerender(<Page {...props(fixture(2), 'category=absent')} />);
  expect(screen.getByRole('status').textContent).toContain('No numeric field is shared');
  expect(screen.getByText('No readable records in this selection.')).toBeTruthy();
});

it('uses data while busy and submits complete changes through ask', () => {
  const w = fixture(6);
  w.records.push(...w.records.slice(0, 2).map((row) => ({ ...row, node: 'armor-' + row.node, collection: 'armor', data: { gain: 1 } })));
  const input = props(w);
  const view = render(<Page {...input} busy />);
  expect(screen.getByRole('status').textContent).toContain('Updating balance');
  expect(screen.getByRole('combobox', { name: 'Category' }).matches(':disabled')).toBe(true);
  expect(screen.getByRole('table', { name: 'Records' })).toBeTruthy();
  view.rerender(<Page {...input} />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Collection' }), { target: { value: 'armor' } });
  expect(input.ask).toHaveBeenLastCalledWith({ collection: 'armor', category: null, gain: null, cost: null, along: null, path: null });
  fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'light' } });
  expect(input.ask).toHaveBeenLastCalledWith({ category: 'light', gain: null, cost: null, along: null, path: null });
  const worth = within(screen.getByRole('form', { name: 'What it is worth' }));
  expect(worth.getByRole('button', { name: 'Compare' }).matches(':disabled')).toBe(true);
  fireEvent.change(worth.getByRole('combobox', { name: 'Gain' }), { target: { value: 'gain' } });
  expect(worth.getByRole('button', { name: 'Compare' }).matches(':disabled')).toBe(true);
  fireEvent.change(worth.getByRole('combobox', { name: 'Cost' }), { target: { value: 'cost' } });
  fireEvent.submit(worth.getByRole('button', { name: 'Compare' }).closest('form')!);
  expect(input.ask).toHaveBeenLastCalledWith({ gain: 'gain', cost: 'cost' });
  const trend = within(screen.getByRole('form', { name: 'Along' }));
  fireEvent.change(trend.getByRole('combobox', { name: 'Along' }), { target: { value: 'level' } });
  fireEvent.change(trend.getByRole('combobox', { name: 'Value' }), { target: { value: 'gain' } });
  fireEvent.submit(trend.getByRole('button', { name: 'Compare' }).closest('form')!);
  expect(input.ask).toHaveBeenLastCalledWith({ along: 'level', path: 'gain' });
});

it('shows printable statistics, standout doors, beaten and excluded records, and a marked break', () => {
  const w = fixture(7);
  w.records[6].data.cost = 0;
  const view = render(<Page {...props(w, 'gain=gain&cost=cost&along=level&path=gain')} />);
  const field = within(screen.getByRole('table', { name: 'Numeric fields' }));
  expect(field.getByRole('columnheader', { name: 'Median' })).toBeTruthy();
  const gain = within(field.getByRole('row', { name: /^Gain / }));
  expect(gain.getAllByRole('cell').slice(0, 4).map((cell) => cell.textContent)).toEqual(['7', '10', '10', '100']);
  fireEvent.click(gain.getByText('1 standout'));
  expect(gain.getByRole('link', { name: /Gear 0005.*100 compared/ }).getAttribute('href')).toEqual(expect.stringContaining('weapon:0005'));
  expect(gain.getByText(/100 compared with a median of 10/, { selector: 'li' })).toBeTruthy();
  const worth = within(screen.getByRole('table', { name: 'Worth' }));
  expect(within(worth.getByRole('row', { name: /^Gear 0002/ })).getByRole('link', { name: 'Gear 0001' })).toBeTruthy();
  fireEvent.click(screen.getByText('Left out of the comparison (1)'));
  expect(screen.getByText('Cost must be above zero.')).toBeTruthy();
  const plot = screen.getByRole('img', { name: 'gain along level' });
  expect(plot.querySelector('polyline')).toBeTruthy();
  // Ensure a real declining step is marked when the overall trend rises.
  w.records[5].data.level = 6;
  w.records[6].data.gain = 120;
  const updated = props(w, 'along=level&path=gain');
  view.rerender(<Page {...updated} />);
  expect(within(view.container).getByRole('img').querySelector('line')).toBeTruthy();
  expect(within(view.container).getByText(/gain falls from 100 to 10/)).toBeTruthy();
});

it('renders the balance study in the existing room', async () => {
  const fetched = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, data: props(fixture(2)).data }), { headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetched);
  render(<StudiesRoom gameId="game" room="study-balance" onBack={() => {}} />);
  expect(await screen.findByRole('table', { name: 'Records' })).toBeTruthy();
  expect(String(fetched.mock.calls[0][0])).toContain('/api/games/game/study/balance');
});

it('can switch directly to a sibling category in the selected collection', () => {
  const w = fixture(6);
  w.records.push({ ...w.records[0], node: 'armor', collection: 'armor', category: 'other' });
  const input = props(w, 'collection=gear&category=light');
  render(<Page {...input} />);
  const category = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Category' });
  expect(category.value).toBe('light');
  expect(Array.from(category.options, ({ value }) => value)).toEqual(['', 'heavy', 'light']);
  fireEvent.change(category, { target: { value: 'heavy' } });
  expect(input.ask).toHaveBeenLastCalledWith({ category: 'heavy', gain: null, cost: null, along: null, path: null });
});

it('updates the comparison controls when their query changes within the same selection', () => {
  const w = fixture(6);
  const view = render(<Page {...props(w, 'category=heavy&gain=gain&cost=cost&along=level&path=gain')} />);
  const value = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name }).value;
  const cost = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Cost' });
  const gain = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Gain' });
  fireEvent.change(gain, { target: { value: 'level' } });
  cost.focus();
  view.rerender(<Page {...props(w, 'category=heavy&gain=gain&cost=cost&along=cost&path=level')} />);
  expect([value('Gain'), value('Cost'), value('Along'), value('Value')]).toEqual(['level', 'cost', 'cost', 'level']);
  expect(document.activeElement).toBe(cost);
  view.rerender(<Page {...props(w, 'category=heavy&gain=cost&cost=gain')} />);
  expect([value('Gain'), value('Cost'), value('Along'), value('Value')]).toEqual(['cost', 'gain', '', '']);
  expect(screen.getByRole('table', { name: 'Worth' })).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});

it('uses floor border, radius and focus tokens for its controls and tables', () => {
  const css = readFileSync('src/components/studies/balance/Page.module.css', 'utf8');
  expect(css).toMatch(/border:\s*var\(--edge-w\) solid var\(--line-2\)/);
  expect(css).toMatch(/border-radius:\s*var\(--radius-m\)/);
  expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:[^;]*solid var\(--focus\)/);
  expect(css).not.toMatch(/border(?:-bottom)?:\s*1px solid/);
});

it('keeps 2,000 rows paged at a phone-sized viewport with native keyboard controls and sortable columns', () => {
  vi.stubGlobal('innerWidth', 390);
  const host = document.createElement('div');
  host.style.width = '390px';
  document.body.append(host);
  const view = render(<Page {...props(fixture(2_000))} />, { container: host });
  const records = within(screen.getByRole('region', { name: 'Records' }));
  const pages = within(screen.getByRole('group', { name: 'Records pages' }));
  expect(records.getAllByRole('row')).toHaveLength(26);
  expect(pages.getByRole('status').textContent).toContain('1–25 of 2000');
  expect(screen.getByRole('region', { name: 'Records' }).getAttribute('tabindex')).toEqual('0');
  const next = pages.getByRole('button', { name: 'Next' });
  next.focus();
  expect(next).toBe(document.activeElement);
  fireEvent.click(next);
  expect(next).toBe(document.activeElement);
  expect(pages.getByRole('status').textContent).toContain('26–50 of 2000');
  expect(records.getByRole('rowheader', { name: 'Gear 0026' })).toBeTruthy();
  fireEvent.click(pages.getByRole('button', { name: 'Previous' }));
  expect(records.getByRole('link', { name: 'Gear 0001' }).getAttribute('href')).toEqual(expect.stringContaining('weapon:0001'));
  expect(records.queryByRole('link', { name: 'Gear 0002' })).toBeNull();
  const cost = records.getByRole('button', { name: 'Cost' });
  cost.focus();
  fireEvent.click(cost);
  expect(cost).toBe(document.activeElement);
  fireEvent.click(cost);
  expect(records.getByRole('columnheader', { name: 'Cost' }).getAttribute('aria-sort')).toEqual('descending');
  expect(within(records.getAllByRole('row')[1]).getByRole('rowheader').textContent).toContain('Gear 2000');
  fireEvent.click(records.getByRole('button', { name: 'Category' }));
  expect(within(records.getAllByRole('row')[1]).getByRole('rowheader').textContent).toContain('Gear 0003');
  fireEvent.click(records.getByRole('button', { name: 'Name' }));
  expect(within(records.getAllByRole('row')[1]).getByRole('rowheader').textContent).toContain('Gear 0001');
  view.unmount();
  host.remove();
});
