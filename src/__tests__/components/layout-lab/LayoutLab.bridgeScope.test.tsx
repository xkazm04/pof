/**
 * The bridge strip is Unreal's connection. The Floor Plan shows it only for an Unreal game; the lab header of
 * Studio and Production showed it for every game, so a Godot game read "reconnecting" about an engine it lacks.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { LayoutLab } from '@/components/layout-lab/LayoutLab';
import { useActiveGameStore } from '@/stores/activeGameStore';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); useActiveGameStore.setState({ gameId: 'pof' }); });
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: false, error: 'offline in test' }) } as unknown as Response)));
});

describe('the bridge strip in the lab header', () => {
  it.each([['pof', 1], ['gtai', 0]] as const)('%s: shown %i time(s)', async (gameId, times) => {
    window.history.replaceState({}, '', `/?v=production&g=${gameId}`);
    useActiveGameStore.setState({ gameId });
    render(<LayoutLab />);
    const production = await screen.findAllByRole('button', { name: 'Production' }, { timeout: 30_000 });
    fireEvent.click(production[0]);
    await screen.findByTestId('lab-production-tabs', {}, { timeout: 30_000 });
    expect(screen.queryAllByRole('button', { name: /Bridge Doctor/ })).toHaveLength(times);
  });
});
