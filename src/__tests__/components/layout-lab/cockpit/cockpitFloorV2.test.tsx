/**
 * The cockpit's Overview is the Floor Plan (`FloorApp`, Floor Plan v2) for every game, built-in or registered,
 * with no address flag (owner decisions 1 and 7, 2026-12-21). It carries its own token scope; without a server
 * (jsdom) it reads the fixtures and says so on the plate. A registered game whose folder broke names the reason.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { GameCockpit } from '@/components/layout-lab/game/cockpit/cockpit';
import { LIGHT } from '@/components/layout-lab/theme';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useGamesListStore } from '@/stores/gamesListStore';
import { builtInSummaries, type GameSummary } from '@/lib/games/gameSummary';

const BROKEN: GameSummary = { id: 'lost-tale', title: 'lost-tale', engine: { kind: 'undecided' }, builtIn: false, root: 'D:/games/lost', problem: 'folder D:/games/lost is not on disk' };

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ success: false, error: 'offline' }) })));
  act(() => { useActiveGameStore.setState({ gameId: 'pof', showAllPipelines: false }); });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useActiveGameStore.setState({ gameId: 'pof', showAllPipelines: false });
  useGamesListStore.setState({ status: 'idle', registered: [], error: null });
  window.history.replaceState({}, '', '/');
});

describe('cockpit: the Overview is the Floor Plan', () => {
  it('renders FloorApp for a built-in game without any flag in the address', async () => {
    window.history.replaceState({}, '', '/layout?v=cockpit&g=pof');
    render(<GameCockpit t={LIGHT} />);
    const app = await screen.findByTestId('floor-app', {}, { timeout: 30_000 });
    expect(app.getAttribute('data-floor-theme')).toBe('universal');
    await waitFor(() => expect(app.textContent?.toLowerCase()).toContain('fixture data, not live'));
    expect(app.textContent).toContain('Pillars of Fortune');
    // The Floor Plan draws its own header: the cockpit's title and strip do not repeat it.
    expect(screen.queryByTestId('cockpit-where')).toBeNull();
  });

  it('renders FloorApp on the Overview of a game with rooms; a room tab shows its room, not the plan', async () => {
    act(() => { useActiveGameStore.setState({ gameId: 'gtai' }); });
    window.history.replaceState({}, '', '/layout?v=cockpit&g=gtai');
    render(<GameCockpit t={LIGHT} />);
    expect(await screen.findByTestId('floor-app', {}, { timeout: 30_000 })).toBeTruthy();
    cleanup();
    window.history.replaceState({}, '', '/layout?v=cockpit&g=gtai&room=night');
    render(<GameCockpit t={LIGHT} />);
    expect(screen.queryByTestId('floor-app')).toBeNull();
    expect(screen.getByTestId('game-cockpit').getAttribute('data-tab')).toBe('night');
  });

  it('a registered game whose folder broke shows the reason, not the Floor Plan', async () => {
    useGamesListStore.setState({ status: 'ok', registered: [BROKEN], error: null });
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve({
      json: () => Promise.resolve(url === '/api/games' ? { success: true, data: { games: [...builtInSummaries(), BROKEN] } } : { success: false, error: 'offline' }),
    })));
    act(() => { useActiveGameStore.setState({ gameId: 'lost-tale' }); });
    render(<GameCockpit t={LIGHT} />);
    const overview = await screen.findByTestId('registered-game-overview');
    expect(overview.getAttribute('data-state')).toBe('problem');
    expect(screen.queryByTestId('floor-app')).toBeNull();
  });
});
