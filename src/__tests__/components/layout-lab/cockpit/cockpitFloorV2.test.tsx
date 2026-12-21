/**
 * Floor Plan v2 behind `fp=2` (port WP0): the cockpit's Overview renders the new `FloorApp` (its own token scope,
 * fixture data labelled as such) only when the address asks for it; without the flag the cockpit is unchanged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});
vi.mock('@/components/layout-lab/game/blueprint/Blueprint', () => ({ Blueprint: () => <div data-testid="blueprint-stub" /> }));

import { GameCockpit } from '@/components/layout-lab/game/cockpit/cockpit';
import { LIGHT } from '@/components/layout-lab/theme';
import { useActiveGameStore } from '@/stores/activeGameStore';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ success: false, error: 'offline' }) })));
  act(() => { useActiveGameStore.setState({ gameId: 'pof', showAllPipelines: false }); });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('cockpit: Floor Plan v2 behind fp=2', () => {
  it('renders FloorApp in the Overview when the address has fp=2', async () => {
    window.history.replaceState({}, '', '/layout?v=cockpit&g=pof&fp=2');
    render(<GameCockpit t={LIGHT} />);
    const app = await screen.findByTestId('floor-app');
    expect(app.getAttribute('data-floor-theme')).toBe('universal');
    // The shell reads the server first; without one (jsdom) it falls back to the fixtures and says so on the plate.
    await waitFor(() => expect(app.textContent?.toLowerCase()).toContain('fixture data, not live'));
    expect(app.textContent).toContain('Pillars of Fortune');
    expect(screen.queryByTestId('blueprint-stub')).toBeNull();
  });

  it('is unchanged without the flag', async () => {
    window.history.replaceState({}, '', '/layout?v=cockpit&g=pof');
    render(<GameCockpit t={LIGHT} />);
    expect(await screen.findByTestId('blueprint-stub')).toBeTruthy();
    expect(screen.queryByTestId('floor-app')).toBeNull();
  });
});
