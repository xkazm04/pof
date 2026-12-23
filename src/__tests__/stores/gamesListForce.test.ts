/**
 * A forced read of the games list never settles for a request that was already on its way: that one may have been
 * answered before the game was registered.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGamesListStore } from '@/stores/gamesListStore';

const game = (id: string) => ({ id, title: id, engine: { kind: 'web' }, builtIn: false });
const answer = (data: unknown) => ({ status: 200, json: async () => ({ success: true, data }) }) as Response;

vi.mock('@/lib/games/gameSummary', () => ({
  isGamesList: (d: { games?: unknown } | null) => Array.isArray(d?.games),
  isGameSummary: (d: { id?: unknown } | null) => typeof d?.id === 'string',
}));

describe('gamesListStore: a forced read', () => {
  const reads: ((r: Response) => void)[] = [];

  beforeEach(() => {
    reads.length = 0;
    useGamesListStore.setState({ status: 'idle', registered: [], error: null });
    vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => (init?.method === 'POST'
      ? Promise.resolve(answer({ game: game('new-game'), created: true }))
      : new Promise<Response>((done) => { reads.push(done); })));
  });

  it('a game registered while the first read is on its way is in the list', async () => {
    const first = useGamesListStore.getState().load();
    const registering = useGamesListStore.getState().register('C:/games/new');
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 0));
    reads[0](answer({ games: [] })); // read before the game existed
    await first;
    await vi.waitFor(() => expect(reads, 'the list is read again after the registration').toHaveLength(2));
    reads[1](answer({ games: [game('new-game')] }));
    expect((await registering).ok).toBe(true);
    expect(useGamesListStore.getState().registered.map((g) => g.id)).toEqual(['new-game']);
  });

  it('two forced reads behind one share a single follow-up', async () => {
    const { load } = useGamesListStore.getState();
    const all = [load(), load({ force: true }), load({ force: true })];
    reads[0](answer({ games: [] }));
    await vi.waitFor(() => expect(reads).toHaveLength(2));
    reads[1](answer({ games: [game('a')] }));
    await Promise.all(all);
    expect(reads).toHaveLength(2);
  });
});
