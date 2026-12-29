/** Sources of a game's own record shows it as stored, read when asked; of any other record it says what it is. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import SourcesBody from '@/components/floor/l2/SourcesDialog';
import PipelinePage from '@/components/floor/l2/pipeline';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { PipelineSchema } from '@/lib/floor/model/l2/pipeline';
import type { FloorL2 } from '@/lib/floor/types';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const item = (more: object = {}) => PipelineSchema.parse({ kind: 'pipeline', l1: { node: 'items', id: 'a.b', name: 'Axe' }, title: 'Axe', shelf: 'Item', overview: [], steps: [], ...more });
const page = (more?: object): FloorL2 => ({ gameId: 'mine', key: 'items.a.b', item: item(more) }) as unknown as FloorL2;
const ctx = (p: FloorL2): DeskContext => ({ gameId: 'mine', page: p, dir: null, open: vi.fn(), media: (x: string) => x } as unknown as DeskContext);
const answer = (body: object, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const own = { own: { collection: 'items', id: 'a.b' } };

describe('the whole record', () => {
  it('holds every stored key as written, in full, and says which private ones are left out', async () => {
    const long = 'w'.repeat(2000);
    const data = { ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`num_${i}`, i])), deep: { aB: { c: { d: { e_f: long } } } }, _secret: 'no' };
    const fetch = answer({ success: true, data: { record: { id: 'a.b', source: 'docs/weapons/axe.txt', name: 'Axe', data, notProven: { model: 'x' } } } });
    vi.stubGlobal('fetch', fetch);
    const p = page(own);
    const { container } = render(<SourcesBody ctx={ctx(p)} page={p} />);
    expect(screen.getByRole('status').textContent).toContain('Reading the stored record');
    await waitFor(() => expect(container.querySelector('[data-role="stored-record"]')).toBeTruthy());
    expect(fetch).toHaveBeenCalledWith('/api/games/mine/records?collection=items&id=a.b', undefined);
    const text = container.querySelector('[data-role="stored-record"]')?.textContent ?? '';
    for (const k of [...Object.keys(data).filter((k) => k !== '_secret'), 'aB', 'e_f']) expect(text).toContain(k);
    expect(text).toContain(long);
    expect(text).toContain('1 private field, whose name starts with "_", is left out.');
    expect(text).not.toContain('secret');
    expect(text).not.toContain('notProven');
    expect(container.textContent).not.toMatch(/a\.b|docs\/weapons\/axe\.txt/);
  });
  it('says that it could not be read, and offers to try again', async () => {
    vi.stubGlobal('fetch', answer({ success: false, error: 'no such record' }, 404));
    const p = page(own);
    render(<SourcesBody ctx={ctx(p)} page={p} />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('The stored record could not be read: no such record'));
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
  it('of another record does not claim to be the stored one', () => {
    const p = page();
    const { container } = render(<SourcesBody ctx={ctx(p)} page={p} />);
    expect(container.textContent).toContain('What this page holds');
    expect(container.textContent).not.toContain('Whole record');
  });
});

it('shows a history line for each writer and reason', () => {
  const at = '2026-12-29T10:00:00.000Z';
  const p = page({ ...own, history: [{ who: 'Ada', at, reason: 'Correct the name' }, { who: 'Bo', at, reason: 'Record its price' }] });
  render(<PipelinePage ctx={ctx(p)} item={PipelineSchema.parse(p.item)} />);
  expect(screen.getByText('History')).toBeTruthy();
  expect(screen.getByText(/Ada.*Correct the name/)).toBeTruthy();
  expect(screen.getByText(/Bo.*Record its price/)).toBeTruthy();
  expect(screen.queryByText(/items\.a\.b|2026-12-29T/)).toBeNull();
});

describe('what a step leaves out', () => {
  it('says of each kind where it can be read', () => {
    const step = { name: 'Build', state: 'partial', reason: 'Started.' };
    const i = item({ steps: [{ ...step, left: 2, cut: 1, noted: 3 }] });
    window.history.replaceState(null, '', '/?step=build');
    const text = render(<PipelinePage ctx={ctx(page())} item={i} />).container.textContent;
    expect(text).toContain('3 notes of this step are written for the engine or the tools: read them under Sources.');
    expect(text).toContain('2 fields kept for the tools are not drawn, here or under Sources.');
    expect(text).toContain('One more part of the result is not drawn on this page.');
  });
});
