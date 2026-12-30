/** `/`: which game it opens, and what it says when there is none to open. The Floor Plan itself is stubbed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/components/floor/FloorApp', () => ({ default: ({ gameId, title }: { gameId: string; title: string }) => <p data-testid="plan">{`${gameId}|${title}`}</p> }));

import { renderToString } from 'react-dom/server';
import { FloorHome } from '@/components/floor/home/FloorHome';
import { chooseGame } from '@/components/floor/shell/currentGame';
import { useGamesListStore } from '@/stores/gamesListStore';
import type { GameSummary } from '@/lib/games/gameSummary';
import type { CopiesStatus } from '@/lib/copies/types';

const game = (id: string, more: Partial<GameSummary> = {}): GameSummary => ({ id, title: `The ${id}`, engine: { kind: 'web' }, builtIn: false, root: `D:/games/${id}`, ...more });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let listed: GameSummary[] | null;
let posts: string[];
let kept: CopiesStatus;
const copy = { name: 'pof-20261224T100000000Z-daily.db', at: '2026-12-24T10:00:00.000Z', reason: 'daily' as const, bytes: 4_100_000 };

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  listed = [game('alpha'), game('beta')]; posts = [];
  kept = { database: { state: 'ok' }, folder: '/x/copies', copies: [], lastGood: null, pending: null, lastResult: null, here: true };
  useGamesListStore.setState({ status: 'idle', games: [], registered: [], error: null });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/copies')) return json({ success: true, data: kept });
    if (init?.method === 'POST') {
      const root = (JSON.parse(String(init.body)) as { root: string }).root;
      posts.push(root);
      if (root === 'D:/games/new') { listed = [...(listed ?? []), game('new')]; return json({ success: true, data: { game: game('new'), created: true } }); }
      return json({ success: false, error: `no pof.game.json in ${root}` }, 400);
    }
    return listed ? json({ success: true, data: { games: listed } }) : json({ success: false, error: 'database is locked' }, 500);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const plan = async () => (await screen.findByTestId('plan')).textContent;
const g = () => new URLSearchParams(window.location.search).get('g');

describe('which game / opens', () => {
  it('the one the address names, before the list of games has arrived, and keeps the place', async () => {
    window.history.replaceState(null, '', '/?g=beta&at=quests/quest:a');
    render(<FloorHome />);
    expect(screen.getByTestId('plan').textContent).toBe('beta|');
    await waitFor(() => expect(screen.getByTestId('plan').textContent).toBe('beta|The beta'));
    expect(window.location.search).toBe('?g=beta&at=quests/quest:a');
  });

  it('at localhost without asking whether this device was let in', async () => {
    render(<FloorHome />);
    await plan();
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).not.toContain('/api/devices/me');
  });

  it('sample data that the address asks for, though no such game is in the list', async () => {
    window.history.replaceState(null, '', '/?g=rtai&sample=1');
    render(<FloorHome />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await new Promise((r) => { setTimeout(r, 20); });
    expect(screen.getByTestId('plan').textContent).toBe('rtai|');
  });

  it('without one: the game opened last, and the address then names it', async () => {
    localStorage.setItem('poof.floor.game', 'beta');
    render(<FloorHome />);
    expect(await plan()).toContain('beta');
    await waitFor(() => expect(g()).toBe('beta'));
  });

  it('without either: the first game that can be read', async () => {
    listed = [game('broken', { problem: 'folder D:/games/broken is not on disk' }), game('alpha')];
    render(<FloorHome />);
    expect(await plan()).toBe('alpha|The alpha');
    expect(g()).toBe('alpha');
  });

  it('a switch changes the address in place and is remembered; Back to an entry of another game opens that one', async () => {
    window.history.replaceState(null, '', '/?g=alpha');
    render(<FloorHome />);
    await plan();
    const entries = window.history.length;
    act(() => chooseGame('beta'));
    expect([await plan(), g(), window.history.length, localStorage.getItem('poof.floor.game')]).toEqual(['beta|The beta', 'beta', entries, 'beta']);
    act(() => { window.history.replaceState(null, '', '/?g=alpha'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(await plan()).toBe('alpha|The alpha');
  });

  it('the server draws the frame only: it cannot know the game', () => {
    const html = renderToString(<FloorHome />);
    expect(html).toContain('data-testid="floor-boot"');
    expect(html).not.toContain('data-testid="plan"');
  });
});

describe('nothing to open', () => {
  it('no game yet: the request for the agent, and a folder can be added', async () => {
    listed = [];
    window.history.replaceState(null, '', '/?g=somewhere-else');
    render(<FloorHome />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Add your first game');
    expect(screen.getByText(/bring-a-game-into-poof\.md/)).toBeTruthy();
    const field = screen.getByLabelText(/Folder of a game/);
    fireEvent.change(field, { target: { value: 'D:/games/empty' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add game' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The game was not added: no pof.game.json in D:/games/empty');
    fireEvent.change(field, { target: { value: ' D:/games/new ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add game' }));
    expect(await plan()).toBe('new|The new');
    expect([posts, g()]).toEqual([['D:/games/empty', 'D:/games/new'], 'new']);
  });

  it('a game this Poof does not know is named, and the ones that open are offered', async () => {
    window.history.replaceState(null, '', '/?g=lost');
    render(<FloorHome />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('There is no game "lost" here');
    expect(localStorage.getItem('poof.floor.game')).not.toBe('lost');
    fireEvent.click(screen.getByRole('button', { name: 'The beta' }));
    expect(await plan()).toBe('beta|The beta');
  });

  it('a game whose folder cannot be read says why, and Try again reads the list again', async () => {
    listed = [game('alpha'), game('gone', { problem: 'folder D:/games/gone is not on disk' })];
    window.history.replaceState(null, '', '/?g=gone');
    render(<FloorHome />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('The gone cannot be read');
    expect(screen.getByText('folder D:/games/gone is not on disk')).toBeTruthy();
    listed = [game('alpha'), game('gone')];
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await plan()).toBe('gone|The gone');
  });

  it('a list that cannot be read keeps a named game open, and says so when no game is named', async () => {
    listed = null;
    window.history.replaceState(null, '', '/?g=alpha');
    render(<FloorHome />);
    await waitFor(() => expect(useGamesListStore.getState().status).toBe('error'));
    expect(screen.getByTestId('plan').textContent).toBe('alpha|');
    cleanup();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
    useGamesListStore.setState({ status: 'idle' });
    render(<FloorHome />);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Poof did not answer');
  });

  it('a damaged database is named, with the way back to a copy', async () => {
    listed = null;
    kept = { ...kept, database: { state: 'damaged', said: 'malformed' }, copies: [copy], lastGood: copy };
    render(<FloorHome />);
    expect(await screen.findByText('Restore that copy')).toBeTruthy();
    expect(screen.queryByText(/If Poof is not running/)).toBeNull();
  });

  it('no game although copies are kept: they are offered; without copies nothing is said of them', async () => {
    listed = [];
    render(<FloorHome />);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByTestId('copies-section')).toBeNull();
    cleanup();
    kept = { ...kept, copies: [copy], lastGood: copy };
    render(<FloorHome />);
    expect((await screen.findByText(/^Last good copy/)).closest('[data-testid=copies-section]')).toBeTruthy();
  });
});

describe('when the file with the games is gone', () => {
  const missing = () => { kept = { ...kept, copies: [copy], lastGood: copy, missing: { at: copy.at, copy } }; };

  it('says it with the date of the newest copy, also when a built-in game would open', async () => {
    listed = [game('gtai', { builtIn: true })];
    missing();
    render(<FloorHome />);
    await screen.findByText('The file with your games is missing');
    expect(screen.getByText(/The newest safe copy is from 24 Dec/)).toBeTruthy();
    expect(screen.queryByTestId('plan')).toBeNull();
    expect(screen.getByText('Restore that copy')).toBeTruthy();
    expect(screen.getByText('Start empty')).toBeTruthy();
  });

  it('starting empty goes on to the start page', async () => {
    listed = [];
    missing();
    render(<FloorHome />);
    const button = await screen.findByText('Start empty');
    kept = { ...kept, missing: null };
    fireEvent.click(button);
    await screen.findByText('Add your first game');
  });
});
