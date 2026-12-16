/**
 * Registered games on the client (WP-H1): the selector lists them after the built-ins (a broken one marked
 * "unavailable"), picking one calls back so the lab opens its Cockpit, and the Cockpit shows Overview only — the
 * facts for a game that resolves, the reason (InlineErrorRetry + StatusTag) for one that does not. With no
 * registered game nothing new is shown. A stale remembered id is never served before the list confirms it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { GameSelector } from '@/components/layout-lab/GameSelector';
import { GameCockpit } from '@/components/layout-lab/game/cockpit/cockpit';
import { LIGHT } from '@/components/layout-lab/theme';
import { useActiveGame, useActiveGameStore, useActiveGameUrlSync, servedGameId } from '@/stores/activeGameStore';
import { useGamesListStore } from '@/stores/gamesListStore';
import type { GameSummary } from '@/lib/games/gameSummary';
import { builtInSummaries } from '@/lib/games/gameSummary';

const NEON: GameSummary = { id: 'neon-run', title: 'Neon Run', engine: { kind: 'web' }, framework: 'arcade-runner', builtIn: false, root: 'D:/games/neon' };
const BROKEN: GameSummary = { id: 'lost-tale', title: 'lost-tale', engine: { kind: 'undecided' }, builtIn: false, root: 'D:/games/lost', problem: 'folder D:/games/lost is not on disk' };

function stubFetch(registered: GameSummary[] | null) {
  const fn = vi.fn((url: string) => {
    const body = url === '/api/games'
      ? (registered ? { success: true, data: { games: [...builtInSummaries(), ...registered] } } : { success: false, error: 'offline' })
      : url.endsWith('/where') ? { success: true, data: { gameId: 'neon-run', readAt: 'x', problems: [] } }
        : { success: false, error: 'offline' };
    return Promise.resolve({ json: () => Promise.resolve(body) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

beforeEach(() => {
  useGamesListStore.setState({ status: 'idle', registered: [], error: null });
  useActiveGameStore.setState({ gameId: 'pof', showAllPipelines: false });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useActiveGameStore.setState({ gameId: 'pof', showAllPipelines: false });
  useGamesListStore.setState({ status: 'idle', registered: [], error: null });
  window.history.replaceState({}, '', '/');
});

const options = () => [...(screen.getByTestId('game-select') as HTMLSelectElement).options].map((o) => [o.value, o.textContent]);

describe('the game selector with registered games', () => {
  it('no registered games: exactly the built-ins, nothing new', async () => {
    stubFetch([]);
    render(<GameSelector />);
    await waitFor(() => expect(useGamesListStore.getState().status).toBe('ok'));
    expect(options()).toEqual([['pof', 'Pillars of Fortune'], ['gtai', 'GTAI: Uprising']]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('lists registered games after the built-ins (a broken one marked unavailable); picking one calls back', async () => {
    stubFetch([NEON, BROKEN]);
    const picked = vi.fn();
    render(<GameSelector onRegisteredPicked={picked} />);
    await waitFor(() => expect(options()).toHaveLength(4));
    expect(options().slice(2)).toEqual([['neon-run', 'Neon Run'], ['lost-tale', 'lost-tale (unavailable)']]);
    fireEvent.change(screen.getByTestId('game-select'), { target: { value: 'neon-run' } });
    expect(useActiveGameStore.getState().gameId).toBe('neon-run');
    expect(picked).toHaveBeenCalledWith('neon-run');
    fireEvent.change(screen.getByTestId('game-select'), { target: { value: 'gtai' } });
    expect(picked).toHaveBeenCalledTimes(1);
  });

  it('a failed list read keeps the built-ins and shows the shared error + Retry', async () => {
    stubFetch(null);
    render(<GameSelector />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('registered games unavailable (offline)');
    expect(options()).toHaveLength(2);
  });
});

describe('the Cockpit of a registered game: Overview only', () => {
  it('a game that resolves: its facts, no room tabs, no Blueprint', async () => {
    stubFetch([NEON]);
    await act(async () => { await useGamesListStore.getState().load(); });
    act(() => { useActiveGameStore.setState({ gameId: 'neon-run' }); });
    render(<GameCockpit t={LIGHT} />);
    const overview = await screen.findByTestId('registered-game-overview');
    expect(overview.getAttribute('data-state')).toBe('ok');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Neon Run');
    expect(screen.getByTestId('registered-game-engine').textContent).toContain('web');
    expect(screen.getByTestId('registered-game-framework').textContent).toBe('arcade-runner');
    expect(screen.getByTestId('registered-game-root').textContent).toBe('D:/games/neon');
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByTestId('blueprint')).toBeNull();
  });

  it('a broken registration: listed with its reason through InlineErrorRetry + StatusTag; Retry re-reads the list', async () => {
    const fn = stubFetch([BROKEN]);
    await act(async () => { await useGamesListStore.getState().load(); });
    act(() => { useActiveGameStore.setState({ gameId: 'lost-tale' }); });
    render(<GameCockpit t={LIGHT} />);
    const overview = await screen.findByTestId('registered-game-overview');
    expect(overview.getAttribute('data-state')).toBe('problem');
    expect(overview.querySelector('[data-status="bad"]')?.textContent?.toLowerCase()).toContain('unavailable');
    expect(screen.getByRole('alert').textContent).toContain('folder D:/games/lost is not on disk');
    expect(fn.mock.calls.some(([u]) => String(u).endsWith('/where'))).toBe(false);
    const before = fn.mock.calls.filter(([u]) => u === '/api/games').length;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /retry/i })); });
    expect(fn.mock.calls.filter(([u]) => u === '/api/games').length).toBe(before + 1);
  });
});

describe('a registered id is served only once the list confirms it', () => {
  it('servedGameId: built-ins as is, a listed id as is, anything else the default', () => {
    expect(servedGameId('gtai', [])).toBe('gtai');
    expect(servedGameId('neon-run', [])).toBe('pof');
    expect(servedGameId('neon-run', [NEON])).toBe('neon-run');
  });

  it('a remembered id the list does not name falls back to the default game', async () => {
    stubFetch([]);
    act(() => { useActiveGameStore.setState({ gameId: 'gone-game' }); });
    const { result } = renderHook(() => { useActiveGameUrlSync(); return useActiveGame(); });
    expect(result.current.gameId).toBe('pof');
    await waitFor(() => expect(useActiveGameStore.getState().gameId).toBe('pof'));
  });

  it('?g=<registered id> is adopted when the list arrives', async () => {
    stubFetch([NEON]);
    window.history.replaceState({}, '', '/?g=neon-run');
    const { result } = renderHook(() => { useActiveGameUrlSync(); return useActiveGame(); });
    await waitFor(() => expect(result.current.gameId).toBe('neon-run'));
    expect(result.current.builtIn).toBe(false);
    expect(result.current.game.manifest).toEqual([]);
    expect(new URLSearchParams(window.location.search).get('g')).toBe('neon-run');
  });
});
