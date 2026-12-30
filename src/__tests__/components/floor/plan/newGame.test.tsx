// @vitest-environment jsdom
/** The request for the agent stands on a blank game's plan, names its folder, and is never shown over a fact or a failed read. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { NewGame } from '@/components/floor/plan/NewGame';
import { useNeedsYou } from '@/components/floor/shell/needsYou';
import type { PickedPlan } from '@/components/floor/shell/sources';
import type { FloorHall, FloorL0 } from '@/lib/floor/types';
import { useGamesListStore } from '@/stores/gamesListStore';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const base = async () => {
  const l0 = await fixtureSource.l0('rtai'), hall = await fixtureSource.hall('rtai');
  if (!l0.ok || !hall.ok) throw new Error('fixture');
  const blank: FloorL0 = {
    ...l0.data, gameId: 'new', meta: { title: 'Blank Slate' }, areas: [], blockers: undefined, decisionAreas: undefined, readiness: undefined, structure: { source: 'derived' },
    hall: { pendingDecisions: { state: 'no-source', note: 'none' }, workingAgents: { state: 'measured', value: 0, source: 'work log' } },
  };
  const none: FloorHall = { ...hall.data, gameId: 'new', decisions: [], explorations: [], voice: [], operations: [], agents: { measured: { value: 0, state: 'measured', source: 'x' }, demo: [] } };
  return { blank, none };
};
/** Counts the Hall of game `new` once, as the shell does. */
async function count(l0: FloorL0, hall: FloorHall | null) {
  const source: FloorSource = { ...fixtureSource, l0: async () => ({ ok: true, data: l0 }), hall: async () => (hall ? { ok: true, data: hall } : { ok: false, error: 'offline' }) };
  const plans = new Map<string, PickedPlan>([['new', { ok: true, gameId: 'new', source, mode: 'api', l0 }]]);
  const hook = renderHook(() => useNeedsYou(['new'], plans));
  await waitFor(() => expect(hall ? hook.result.current.has('new') : true).toBe(true), { timeout: 4000 });
  hook.unmount();
}

describe('a game nothing is written about', () => {
  it('says so and copies a request that names its folder', async () => {
    const { blank, none } = await base();
    await count(blank, none);
    useGamesListStore.setState({ status: 'ok', games: [{ id: 'new', title: 'Blank Slate', engine: { kind: 'web' }, builtIn: false, root: 'D:/games/blank' }] });
    const written: string[] = [];
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: async (t: string) => { written.push(t); } } });
    render(<NewGame gameId="new" l0={blank} waiting={{ count: 0 }} />);
    expect(screen.getByTestId('floor-new-game').textContent).toContain('Nothing has been written about Blank Slate yet');
    fireEvent.click(screen.getByRole('button', { name: 'Copy the request' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Copied.'));
    expect(written[0]).toContain('bring-a-game-into-poof.md');
    expect(written[0]).toContain('D:/games/blank');
  });

  it('stays over the rooms Poof filled itself, as one line that opens', async () => {
    const { blank, none } = await base();
    await count(blank, none);
    const room = (id: string): FloorL0['areas'][number] => ({ id, group: 'core', label: id, state: 'measured', metrics: [{ label: 'changes', value: 2 }] });
    const { rerender } = render(<NewGame gameId="new" l0={{ ...blank, areas: [room('game-history')] }} waiting={{ count: 0 }} />);
    expect(screen.getByTestId('floor-new-game').textContent).toContain('Poof found these rooms by itself.');
    expect(screen.queryByRole('button', { name: 'Copy the request' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask your agent' }));
    expect(screen.getByRole('button', { name: 'Copy the request' })).toBeTruthy();
    rerender(<NewGame gameId="new" l0={{ ...blank, areas: [room('game-history'), room('codex')] }} waiting={{ count: 0 }} />);
    expect(screen.queryByTestId('floor-new-game')).toBeNull();
  });

  it('is gone with the first fact, and is not claimed before the Hall was read', async () => {
    const { blank, none } = await base();
    await count(blank, none);
    render(<NewGame gameId="new" l0={{ ...blank, meta: { title: 'Blank Slate', pitch: 'A word.' } }} waiting={{ count: 0 }} />);
    expect(screen.queryByTestId('floor-new-game')).toBeNull();
    cleanup();
    render(<NewGame gameId="new" l0={blank} />);
    expect(screen.queryByTestId('floor-new-game')).toBeNull();
    cleanup();
    render(<NewGame gameId="never-read" l0={blank} waiting={{ count: 0 }} />);
    expect(screen.queryByTestId('floor-new-game')).toBeNull();
  });
});
