// @vitest-environment jsdom
/** "Add a game" from the switcher and from a game that cannot be read, and the list catching up by itself. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/components/floor/FloorApp', () => ({ default: ({ gameId }: { gameId: string }) => <p data-testid="plan">{gameId}</p> }));

import { FloorHome } from '@/components/floor/home/FloorHome';
import { GameSwitch } from '@/components/floor/shell/GameSwitch';
import { useGamesListStore } from '@/stores/gamesListStore';
import type { GameSummary } from '@/lib/games/gameSummary';

const game = (id: string, more: Partial<GameSummary> = {}): GameSummary => ({ id, title: `The ${id}`, engine: { kind: 'web' }, builtIn: false, root: `D:/games/${id}`, ...more });
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });
const no = (error: string) => new Response(JSON.stringify({ success: false, error }), { status: 400 });
let listed: GameSummary[];
let patches: unknown[];
let reads: number;

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/?g=alpha');
  listed = [game('alpha'), game('gone', { problem: 'folder D:/games/gone is not on disk' })]; patches = []; reads = 0;
  useGamesListStore.setState({ status: 'idle', games: [], registered: [], error: null });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/status/gate')) return ok({ token: 't' });
    if (init?.method === 'POST') return no('game id "gone" is already registered');
    if (init?.method === 'PATCH') {
      const b = JSON.parse(String(init.body)) as { root: string; confirm?: boolean };
      patches.push(b);
      if (b.root === 'D:/games/wrong') return no('names "other"');
      if (b.confirm) listed = [game('alpha'), game('gone', { root: b.root })];
      return ok({ id: 'gone', from: 'D:/games/gone', to: b.root, moved: !!b.confirm, says: `Poof will read it from ${b.root}.` });
    }
    reads++;
    return ok({ games: listed });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const tabs = [{ id: 'alpha', title: 'The alpha', line: 'Web', hint: 'The alpha' }];
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Add a game in the switcher', () => {
  it('opens one dialog from the menu, keeps the page keys quiet, and gives the focus back without moving', async () => {
    const onGame = vi.fn();
    render(<GameSwitch games={tabs} gameId="alpha" onGame={onGame} />);
    const menu = screen.getByRole('button', { name: /^Game: The alpha/ });
    fireEvent.click(menu);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a game', hidden: true }).find((b) => b.textContent === 'Add a game')!);
    const dialog = screen.getByTestId('add-game');
    expect(dialog.textContent).toContain('Ask your agent');
    expect(screen.getByLabelText(/Folder of a game/)).toBeTruthy();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByTestId('add-game')).toBeNull();
    expect(document.activeElement).toBe(menu);
    expect([onGame.mock.calls.length, window.location.search]).toEqual([0, '?g=alpha']);
  });

  it('a folder of a known game is moved only after the owner confirms, then that game opens', async () => {
    useGamesListStore.setState({ status: 'ok', games: listed });
    const onGame = vi.fn();
    render(<GameSwitch games={tabs} gameId="alpha" onGame={onGame} />);
    fireEvent.click(document.querySelector('[data-role="app-game-add"]')!);
    type(/Folder of a game/, 'D:/games/moved');
    fireEvent.click(screen.getByRole('button', { name: 'Add game' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Read it from this folder' }));
    await waitFor(() => expect(onGame).toHaveBeenCalledWith('gone'));
    expect(patches).toEqual([{ root: 'D:/games/moved' }, { id: 'gone', root: 'D:/games/moved', confirm: true }]);
    expect(screen.queryByTestId('add-game')).toBeNull();
  });
});

describe('a game that cannot be read', () => {
  it('says what is safe, takes the new folder, and opens the game again', async () => {
    window.history.replaceState(null, '', '/?g=gone');
    render(<FloorHome />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('The gone cannot be read');
    expect(screen.getByText(/decisions, records and proofs are safe/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a game' })).toBeTruthy();
    type(/Folder where the game is now/, 'D:/games/wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Use this folder' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The folder was not changed: names "other"');
    type(/Folder where the game is now/, 'D:/games/moved');
    fireEvent.click(screen.getByRole('button', { name: 'Use this folder' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Read it from this folder' }));
    expect((await screen.findByTestId('plan')).textContent).toBe('gone');
  });
});

describe('an open page', () => {
  it('lists a game registered meanwhile when the window comes back, and keeps the list when that read fails', async () => {
    render(<FloorHome />);
    await screen.findByTestId('plan');
    await waitFor(() => expect(useGamesListStore.getState().status).toBe('ok'));
    listed = [...listed, game('new')];
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(useGamesListStore.getState().games.map((g) => g.id)).toContain('new'));
    vi.stubGlobal('fetch', vi.fn(async () => no('database is locked')));
    await act(async () => { await useGamesListStore.getState().load({ force: true, quiet: true }); });
    expect(useGamesListStore.getState().status).toBe('ok');
    expect(reads).toBeGreaterThanOrEqual(2);
  });
});
