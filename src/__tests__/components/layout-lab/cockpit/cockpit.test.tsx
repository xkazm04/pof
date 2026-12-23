/**
 * The Cockpit (spark game-cockpit, 2026-12-13): tabs DERIVED from `roomsOf(game)` (Overview first, rooms in
 * that order), `room=` selecting the tab (unknown / foreign room -> Overview), and the "where it stands" strip
 * (absent figures not shown, never 0; each figure a link into its room; problems as one quiet line).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { GameCockpit } from '@/components/layout-lab/game/cockpit/cockpit';
import { activeCockpitTab, cockpitTabs } from '@/components/layout-lab/game/cockpit/cockpitTabs';
import { whereFigures } from '@/components/layout-lab/game/cockpit/cockpitWhere';
import { LIGHT } from '@/components/layout-lab/theme';
import { GAMES } from '@/lib/games/registry';
import { roomsOf } from '@/lib/games/rooms';
import { useActiveGameStore } from '@/stores/activeGameStore';
import type { WhereItStands } from '@/lib/games/whereTypes';

const where = (over: Partial<WhereItStands> = {}): WhereItStands => ({
  gameId: 'gtai', readAt: '2026-12-13T08:00:00Z',
  main: { sha: 'a1b2c3d', subject: 'feat: arena dash', at: '2026-12-13T07:00:00Z' },
  lastNight: { night: 'n39', root: 'gtai-n39', hasPage: true, lanes: 4, calls: 6, openCalls: 2 },
  openDecisions: 3, problems: ['art root missing'], ...over,
});

function stubFetch(w: WhereItStands = where()) {
  const fn = vi.fn((url: string) => {
    const data = url.endsWith('/where') ? w
      : url.endsWith('/nights') ? { gameId: 'gtai', readAt: 'x', configured: false, reason: 'no roots', nights: [] }
      : null;
    return Promise.resolve({ json: () => Promise.resolve(data ? { success: true, data } : { success: false, error: 'offline' }) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
beforeEach(() => { act(() => { useActiveGameStore.setState({ gameId: 'gtai', showAllPipelines: false }); }); });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useActiveGameStore.setState({ gameId: 'pof', showAllPipelines: false });
  window.history.replaceState({}, '', '/');
});

describe('the tab row on a phone', () => {
  it('scrolls the open room into the row when it lies past the edge', async () => {
    window.history.replaceState({}, '', '/?room=combat');
    stubFetch();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const at = this.getAttribute('role') === 'tab' ? { left: 420, right: 500 } : { left: 16, right: 374 };
      return { ...at, x: at.left, y: 0, top: 0, bottom: 30, height: 30, width: at.right - at.left, toJSON: () => at };
    });
    render(<GameCockpit t={LIGHT} />);
    const row = (await screen.findByRole('tablist')).parentElement!;
    // Once when it opens, once more when the counts arrive and push the tab right again.
    await waitFor(() => expect(row.scrollLeft).toBe(252));
    vi.restoreAllMocks();
  });
});

describe('cockpit tabs — derived from the game', () => {
  it('keeps the existing order; the Cast tab retired with the Blueprint (its characters live in the Floor Plan)', () => {
    expect(cockpitTabs(GAMES.gtai).map((t) => t.id)).toEqual(['overview', ...roomsOf(GAMES.gtai)]);
    expect(roomsOf(GAMES.gtai)).toEqual(['night', 'art', 'decisions', 'voice', 'combat']);
    expect(cockpitTabs(GAMES.pof).map((t) => t.id)).toEqual(['overview']);
    expect(activeCockpitTab('cast', GAMES.gtai)).toBe('overview');
  });

  it('room= picks the tab; an unknown or foreign room falls back to Overview', () => {
    expect(activeCockpitTab('voice', GAMES.gtai)).toBe('voice');
    expect(activeCockpitTab('toString', GAMES.pof)).toBe('overview');
    expect(activeCockpitTab(null, GAMES.gtai)).toBe('overview');
    expect(activeCockpitTab('bogus', GAMES.gtai)).toBe('overview');
    expect(activeCockpitTab('voice', GAMES.pof)).toBe('overview');
  });

  it('renders the TabBar from roomsOf with room= selected, and a tab click writes room=', async () => {
    stubFetch();
    window.history.replaceState({}, '', '/?room=night');
    render(<GameCockpit t={LIGHT} />);
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent?.replace(/\d+$/, ''))).toEqual(['Overview', 'Night', 'Art', 'Decisions', 'Voice', 'Combat']);
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('Night');
    expect(screen.getByTestId('game-cockpit').getAttribute('data-tab')).toBe('night');
    await screen.findByText('No night roots configured');
    // The shared empty state paints with the app's dark-shell text: on the light lab floor its title was 1.01:1.
    expect(screen.getByTestId('game-cockpit').style.getPropertyValue('--text')).toBe('var(--lab-ink-deep)');
    fireEvent.click(screen.getByRole('tab', { name: /Art/ }));
    expect(new URLSearchParams(window.location.search).get('room')).toBe('art');
    expect(screen.getByTestId('game-cockpit').getAttribute('data-tab')).toBe('art');
  });
});

describe('where it stands', () => {
  it('shows only the figures it has — an absent one is left out, never 0', () => {
    expect(whereFigures(where()).map((f) => f.id)).toEqual(['main', 'night', 'decisions']);
    expect(whereFigures(where({ openDecisions: 0 })).find((f) => f.id === 'decisions')?.text).toBe('0 open asks');
    expect(whereFigures({ gameId: 'pof', readAt: 'x', problems: [] })).toEqual([]);
    expect(whereFigures(where()).find((f) => f.id === 'night')?.text).toBe('Night n39 · 4 lanes · 2 open calls');
  });

  it('each figure links into its room; problems sit beneath as one quiet line', async () => {
    stubFetch();
    window.history.replaceState({}, '', '/?room=night');
    render(<GameCockpit t={LIGHT} />);
    const strip = await screen.findByTestId('cockpit-where');
    expect(within(strip).getByTestId('cockpit-where-main').tagName).toBe('SPAN');
    expect(within(strip).queryByTestId('cockpit-where-art')).toBeNull();
    expect(screen.getByTestId('cockpit-where-problems').textContent).toContain('art root missing');
    fireEvent.click(within(strip).getByTestId('cockpit-where-decisions'));
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('room')).toBe('decisions'));
  });
});
