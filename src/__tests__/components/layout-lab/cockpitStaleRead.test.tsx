// @vitest-environment jsdom
/** A cockpit read that fails after a good one keeps the good data on screen, and must say that it is old. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});
import { useApiRead } from '@/components/layout-lab/game/cockpit/cockpitData';
import { ArtRoom } from '@/components/layout-lab/game/cockpit/art/artRoom';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });
const answer = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
const isN = (v: unknown): v is { n: number } => !!v && typeof (v as { n?: unknown }).n === 'number';

describe('useApiRead', () => {
  it('carries the reason of a failed re-read beside the data it kept, until a good read', async () => {
    let body: unknown = { success: true, data: { n: 1 } };
    vi.stubGlobal('fetch', vi.fn(() => answer(body)));
    const { result } = renderHook(() => useApiRead('/api/x', isN));
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ok', data: { n: 1 } }));
    body = { success: false, error: 'disk is busy' };
    act(() => result.current.reread());
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ok', data: { n: 1 }, stale: 'disk is busy' }));
    body = { success: true, data: { n: 2 } };
    act(() => result.current.reread());
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ok', data: { n: 2 } }));
  });
});

describe('ArtRoom', () => {
  it('says the round may be out of date when the read after a submit fails', async () => {
    let down = false;
    const img = (image: string) => ({ id: `r1__${image}`, image, url: `/x/${image}` });
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/decisions/gate')) return answer({ success: true, data: { token: 'tok' } });
      if (init?.method === 'POST') { down = true; return answer({ success: true, data: {} }); }
      if (down) return answer({ success: false, error: 'folder is locked' });
      return answer({ success: true, data: url.includes('?round=')
        ? { gameId: 'gtai', round: 'r1', readAt: 'a', title: 'One', problems: [], images: [img('a')] }
        : { gameId: 'gtai', readAt: 'a', configured: true, problems: [], rounds: [{ round: 'r1', title: 'One', images: 1, judged: 0 }] } });
    }));
    render(<ArtRoom gameId="gtai" />);
    await screen.findByTestId('art-round');
    fireEvent.click(within(screen.getByTestId('art-image')).getByTestId('art-keep'));
    await waitFor(() => expect((screen.getByTestId('art-submit') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('art-submit'));
    expect(await screen.findByText(/may be out of date \(folder is locked\)/)).toBeTruthy();
    expect(screen.getByTestId('art-round')).toBeTruthy();
  });
});
