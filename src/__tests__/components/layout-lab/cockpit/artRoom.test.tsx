/**
 * The Cockpit's Art room over a stubbed fetch (spark game-cockpit, 2026-12-13): the round roster
 * ("judged/images"), the grid with keep/drop toggles + comments, ONE submit per round carrying only the changed
 * images and the human-gate header, and the large view in `ui/Modal`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { ArtRoom } from '@/components/layout-lab/game/cockpit/art/artRoom';
import type { ArtBoard, ArtRound } from '@/lib/games/art/artTypes';

const board: ArtBoard = {
  gameId: 'gtai', readAt: '2026-12-13T08:00:00Z', configured: true, problems: [],
  rounds: [
    { round: 'r2-rivet', title: 'Rivet, round 2', images: 3, judged: 1, at: '2026-12-12T10:00:00Z' },
    { round: 'r1-city', images: 2, judged: 2, at: '2026-12-01T10:00:00Z' },
  ],
};
const img = (image: string, over: Partial<ArtRound['images'][number]> = {}) =>
  ({ id: `r2-rivet__${image}`, image, url: `/api/games/gtai/art/media?round=r2-rivet&image=${image}`, ...over });
const round: ArtRound = {
  gameId: 'gtai', round: 'r2-rivet', readAt: '2026-12-13T08:00:00Z', title: 'Rivet, round 2', problems: [],
  images: [img('a', { verdict: 'keep', comment: 'good' }), img('b'), img('c')],
};

type Res = { success: boolean; data?: unknown; error?: string };
function stubFetch() {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    const res: Res = url.endsWith('/decisions/gate') ? { success: true, data: { token: 'tok' } }
      : init?.method === 'POST' ? { success: true, data: {} }
      : url.includes('?round=') ? { success: true, data: round }
      : { success: true, data: board };
    return Promise.resolve({ json: () => Promise.resolve(res) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });
const card = (id: string) => screen.getAllByTestId('art-image').find((c) => c.getAttribute('data-id') === id)!;

describe('ArtRoom', () => {
  it('rosters the rounds newest first with judged/images and opens the newest', async () => {
    stubFetch();
    render(<ArtRoom gameId="gtai" />);
    await screen.findByTestId('art-round');
    const items = screen.getAllByTestId('art-roster-item');
    expect(items.map((i) => i.textContent)).toEqual([expect.stringContaining('1/3'), expect.stringContaining('2/2')]);
    expect(items[0].textContent).toContain('Rivet, round 2');
    expect(screen.getAllByTestId('art-image')).toHaveLength(3);
  });

  it('ONE submit sends only the changed images, with the gate header', async () => {
    const fn = stubFetch();
    render(<ArtRoom gameId="gtai" />);
    await screen.findByTestId('art-round');
    fireEvent.click(within(card('r2-rivet__b')).getByTestId('art-drop'));
    fireEvent.change(within(card('r2-rivet__b')).getByRole('textbox'), { target: { value: ' too busy ' } });
    fireEvent.click(within(card('r2-rivet__c')).getByTestId('art-keep'));
    fireEvent.click(within(card('r2-rivet__c')).getByTestId('art-keep')); // toggled off: not sent
    // A recorded keep cannot be withdrawn by toggling it off.
    fireEvent.click(within(card('r2-rivet__a')).getByTestId('art-keep'));
    expect(within(card('r2-rivet__a')).getByTestId('art-keep').getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect((screen.getByTestId('art-submit') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('art-submit'));
    await waitFor(() => expect(fn.mock.calls.some(([, i]) => (i as RequestInit | undefined)?.method === 'POST')).toBe(true));
    const [url, init] = fn.mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === 'POST') as [string, RequestInit];
    expect(url).toBe('/api/games/gtai/art');
    expect(JSON.parse(init.body as string)).toEqual({ round: 'r2-rivet', verdicts: [{ id: 'r2-rivet__b', verdict: 'drop', comment: 'too busy' }] });
    expect((init.headers as Record<string, string>)['x-voice-gate']).toBe('tok');
  });

  it('unsent keeps, drops and comments are still there after leaving the tab and coming back', async () => {
    stubFetch();
    const first = render(<ArtRoom gameId="gtai" />);
    await screen.findByTestId('art-round');
    fireEvent.click(within(card('r2-rivet__b')).getByTestId('art-drop'));
    fireEvent.change(within(card('r2-rivet__c')).getByRole('textbox'), { target: { value: 'redo the hands' } });
    first.unmount();
    render(<ArtRoom gameId="gtai" />);
    await screen.findByTestId('art-round');
    expect(within(card('r2-rivet__b')).getByTestId('art-drop').getAttribute('aria-pressed')).toBe('true');
    expect((within(card('r2-rivet__c')).getByRole('textbox') as HTMLInputElement).value).toBe('redo the hands');
  });

  it('a click opens the large view in a dialog carrying the same toggles', async () => {
    stubFetch();
    render(<ArtRoom gameId="gtai" />);
    await screen.findByTestId('art-round');
    fireEvent.click(screen.getByRole('button', { name: 'View b large' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('img')?.getAttribute('src')).toContain('image=b');
    fireEvent.click(within(dialog).getByTestId('art-keep'));
    expect(within(card('r2-rivet__b')).getByTestId('art-keep').getAttribute('aria-pressed')).toBe('true');
  });
});
