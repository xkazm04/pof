/** The old art rounds over a stubbed fetch: look only, the recorded words, and an old unsent answer of this browser. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ArtRoom } from '@/components/art/artRoom';
import type { ArtBoard, ArtRound } from '@/lib/games/art/artTypes';

const board: ArtBoard = {
  gameId: 'gtai', configured: true, problems: [],
  rounds: [{ round: 't-2026-11-05', title: 'Rivet, round 2', date: '2026-11-05', images: 4 }, { round: 'city', images: 1 }],
};
const img = (image: string, over: Partial<ArtRound['images'][number]> = {}) => ({ id: `r__${image}`, image, url: `/x/${image}`, ...over });
const round: ArtRound = {
  gameId: 'gtai', round: 't-2026-11-05', title: 'Rivet, round 2', problems: [], unmatched: 23,
  images: [img('a', { verdict: 'keep', comment: 'good' }), img('b', { verdict: 'iterate' }), img('c', { verdict: 'maybe' }), img('d')],
};
const KEY = 'pof:art-draft:gtai:t-2026-11-05';

function stubFetch(detail: unknown = { success: true, data: round }) {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    void init;
    return Promise.resolve({ json: () => Promise.resolve(url.includes('?round=') ? detail : { success: true, data: board }) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const open = async () => { render(<ArtRoom gameId="gtai" />); await screen.findByTestId('art-round'); };
const card = (image: string) => within(screen.getAllByTestId('art-image').find((c) => c.getAttribute('data-id') === `r__${image}`)!);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

describe('ArtRoom', () => {
  it('lists the rounds with their pictures and date, and writes nothing', async () => {
    const fn = stubFetch();
    await open();
    const items = screen.getAllByTestId('art-roster-item').map((i) => i.textContent);
    expect(items[0]).toContain('Rivet, round 2');
    expect(items[0]).toContain('2026-11-05');
    expect(items[0]).toContain('4 pictures');
    expect(items[1]).toContain('1 picture');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /keep|drop|submit/i })).toBeNull();
    expect(screen.queryByText(/judged/)).toBeNull();
    expect(fn.mock.calls.map(([u]) => u)).toEqual(['/api/games/gtai/art', '/api/games/gtai/art?round=t-2026-11-05']);
    expect(fn.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true);
  });

  it('shows the recorded word and comment in plain English, and counts what matches no picture', async () => {
    stubFetch();
    await open();
    expect(card('a').getByTestId('art-answer').textContent).toBe('Keptgood');
    expect(card('b').getByTestId('art-answer').textContent).toBe('Asked for another version');
    expect(card('c').getByTestId('art-answer').textContent).toBe('Recorded as “maybe”');
    expect(card('d').getByTestId('art-no-answer').textContent).toBe('No answer recorded');
    expect(screen.getByTestId('art-unmatched').textContent).toBe('23 recorded answers are about pictures no longer in this folder.');
  });

  it('a round nobody answered says so once, not on every picture', async () => {
    stubFetch({ success: true, data: { ...round, unmatched: 0, images: [img('a'), img('d')] } });
    await open();
    expect(screen.getByTestId('art-none').textContent).toContain('No answers were recorded');
    expect(screen.queryByTestId('art-no-answer')).toBeNull();
    expect(screen.queryByTestId('art-unmatched')).toBeNull();
  });

  it('an answer that was never sent is shown on its picture and goes only when dismissed', async () => {
    stubFetch();
    sessionStorage.setItem(KEY, JSON.stringify({ r__d: { verdict: 'drop', comment: 'redo the hands' }, r__gone: { comment: 'x' } }));
    await open();
    expect(card('d').getByTestId('art-not-sent-text').textContent).toBe('Dropped: redo the hands');
    expect(screen.getByRole('group', { name: 'Not sent for r__gone' })).toBeTruthy();
    expect(Object.keys(JSON.parse(sessionStorage.getItem(KEY)!))).toEqual(['r__d', 'r__gone']);
    fireEvent.click(card('d').getByTestId('art-dismiss'));
    expect(card('d').queryByTestId('art-not-sent')).toBeNull();
    expect(Object.keys(JSON.parse(sessionStorage.getItem(KEY)!))).toEqual(['r__gone']);
    fireEvent.click(screen.getByTestId('art-dismiss'));
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('a click opens the large view with the recorded answer', async () => {
    stubFetch();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'View a large' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('/x/a');
    expect(within(dialog).getByTestId('art-answer').textContent).toBe('Keptgood');
  });

  it('a round that can not be read says so, with a retry', async () => {
    stubFetch({ success: false, error: 'folder is locked' });
    render(<ArtRoom gameId="gtai" />);
    expect(await screen.findByText(/round t-2026-11-05 unavailable \(folder is locked\)/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /retry/i })).toBeTruthy();
  });
});
