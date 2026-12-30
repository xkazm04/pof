import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeriesPage } from '@/components/series/SeriesPage';
import type { CanonRead, CanonRow, SeriesRead } from '@/lib/series/wire';

const counts = { kept: 0, changed: 0, 'left out': 0, against: 0, 'not said': 0, 'not expected': 0 };
const series: SeriesRead = {
  id: 'shore', title: 'The Shore', parts: [
    { game: 'first', label: 'Part one', place: 'main', known: true, counts },
    { game: 'second', label: 'Part two', place: 'main', known: false, counts: { ...counts, changed: 1 } },
  ],
};
const row: CanonRow = {
  id: 'flood', kind: 'event', says: 'The harbour flooded.', since: 'first', about: ['Harbour'], weight: 'open',
  from: { game: 'first', node: 'event:flood' }, quote: 'The water took the harbour.',
  carry: { second: { entry: 'flood', state: 'changed', says: 'The sea receded.', stand: {
    entry: 'flood', game: 'second', state: 'changed', node: 'record:events/tide', why: 'The moon moved.',
    says: 'The sea receded.', by: 'owner', at: '2026-12-30',
  } } },
};

function serve(entries: CanonRow[], extra?: (url: string, init?: RequestInit) => unknown) {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const data = url === '/api/series/shore' ? series : url.includes('/canon?') ? {
      entries, total: entries.length, offset: 0, nextOffset: null,
    } satisfies CanonRead : extra?.(url, init);
    if (data === undefined) throw new Error(`Unexpected request ${url}`);
    return Response.json({ success: true, data });
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the series page', () => {
  it('opens a stand with its evidence and sends filters to the canon reader', async () => {
    const fetcher = serve([row]);
    render(<SeriesPage id="shore" part={null} entry={null} />);
    const parts = await screen.findByRole('list', { name: 'Parts in story order' });
    expect(within(parts).getAllByRole('heading').map((p) => p.textContent)).toEqual(['Part one', 'Part two']);
    expect(within(parts).getByText(/Game unavailable/)).toBeTruthy();
    const mark = await screen.findByRole('button', { name: 'changed, Part two, The harbour flooded.' });
    mark.focus();
    expect(document.activeElement).toBe(mark);
    fireEvent.click(mark);
    expect(screen.getByText('The moon moved.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the evidence' }).getAttribute('href'))
      .toBe('/series/shore/source?game=second&node=record%3Aevents%2Ftide');
    fireEvent.change(screen.getByLabelText('Part'), { target: { value: 'second' } });
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'changed' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'event' } });
    await screen.findByRole('table');
    expect(fetcher.mock.calls.at(-1)?.[0]).toBe('/api/series/shore/canon?part=second&state=changed&kind=event&offset=0');
  });

  it('orders events by their starting part and shows the change in the named part', async () => {
    serve([{ ...row, id: 'later', since: 'second', says: 'A new harbour opened.', carry: {} }, row]);
    render(<SeriesPage id="shore" part={null} entry={null} />);
    fireEvent.click(await screen.findByRole('button', { name: 'One world, in order' }));
    const timeline = await screen.findByRole('region', { name: 'One world, in order' });
    const links = await within(timeline).findAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['The harbour flooded.', 'A new harbour opened.', 'The sea receded.']);
    expect(within(timeline).getByText(/The sea receded/)).toBeTruthy();
  });

  it('opens the full canon row from Find with one canon request', async () => {
    const fetcher = serve([row]);
    render(<SeriesPage id="shore" part="second" entry="flood" />);
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('button', { name: 'Source, Part one, The harbour flooded.' })).toBeTruthy();
    expect(within(table).getByRole('button', { name: 'changed, Part two, The harbour flooded.' })).toBeTruthy();
    expect(within(table).queryByText('An earlier entry.')).toBeNull();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/series/shore', '/api/series/shore/canon?entry=flood']);
  });

  it('sends an owner canon edit with the Floor Plan gate', async () => {
    const fetcher = serve([row], (url) => url.endsWith('/gate') ? { token: 'gate-token' } : {});
    render(<SeriesPage id="shore" part={null} entry={null} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Source, Part one, The harbour flooded.' }));
    fireEvent.click(screen.getByText('Edit canon'));
    const editor = screen.getByLabelText('Canon entry (JSON)') as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: JSON.stringify({ ...JSON.parse(editor.value), says: 'The harbour stayed dry.' }) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save canon' }));
    await screen.findByText('Canon saved.');
    expect(fetcher.mock.calls.map(([url]) => url)).toContain('/api/games/first/status/gate');
    const write = fetcher.mock.calls.find(([url]) => url === '/api/series/shore/write')?.[1];
    expect(new Headers(write?.headers).get('x-poof-gate')).toBe('gate-token');
    expect(JSON.parse(String(write?.body))).toMatchObject({
      op: 'setCanon', owner: true, entries: [{ id: 'flood', says: 'The harbour stayed dry.' }],
    });
  });

  it('uses the game gate to keep a drifted field with a reason and refreshes the panel', async () => {
    let settled = false;
    const record = {
      game: 'second', collection: 'events', id: 'tide',
      origin: { game: 'first', collection: 'events', id: 'tide', at: 'one', as: 'same' },
      sourceAt: 'two', changes: [{ field: 'name', before: 'Old tide', source: 'New tide', local: 'Our tide' }],
    };
    const fetcher = serve([], (url) => {
      if (url.endsWith('/drift')) return { drift: settled ? [] : [record] };
      if (url.endsWith('/gate')) return { token: 'gate-token' };
      if (url.endsWith('/write')) { settled = true; return { drift: record }; }
    });
    render(<SeriesPage id="shore" part={null} entry={null} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Drift' }));
    const summary = await screen.findByText('tide · events · second');
    summary.parentElement!.setAttribute('open', '');
    expect(screen.getByText('Old tide')).toBeTruthy();
    expect(screen.getByText('New tide')).toBeTruthy();
    expect(screen.getByText('Our tide')).toBeTruthy();
    const keep = screen.getByRole('button', { name: 'Keep this part’s name' }) as HTMLButtonElement;
    expect(keep.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason to keep name'), { target: { value: 'This part has its own tide.' } });
    fireEvent.click(keep);
    await screen.findByText('No records have drifted from their originals.');
    const request = fetcher.mock.calls.find(([url]) => url.endsWith('/write'));
    expect(JSON.parse(String(request?.[1]?.body))).toMatchObject({
      op: 'settleDrift', action: 'keep', id: 'tide', field: 'name', sourceAt: 'two', why: 'This part has its own tide.',
    });
  });
});
