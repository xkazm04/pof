'use client';

/**
 * The REGISTERED games, as the server lists them (`GET /api/games`, WP-H1). Built-in games are code and never
 * wait on this list; a registered game reaches the client only through it.
 *
 * Nothing here is persisted: the list is server truth, re-read per session (a stale list naming a deleted
 * registration must not outlive a reload). `load()` de-duplicates concurrent calls; a forced one never settles for
 * a read already on its way, which may predate the change it was forced for. `register(root)` POSTs a folder and
 * re-reads the list. `move` is the owner pointing a game at another folder. A failed read keeps the last good list and names its error.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { tryApiFetch } from '@/lib/api-utils';
import { UI_TIMEOUTS } from '@/lib/constants';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import {
  isGameSummary, isGamesList, type GameSummary, type MoveGameOutcome, type MoveGameRequest, type RegisterGameRequest,
} from '@/lib/games/gameSummary';
import type { Result } from '@/types/result';

export const GAMES_URL = '/api/games';

export type GamesListStatus = 'idle' | 'loading' | 'ok' | 'error';

export interface GamesListState {
  status: GamesListStatus;
  /** Every game, as the server lists them; a broken one carries `problem`. */
  games: GameSummary[];
  /** Those that are not built in, in registration order. */
  registered: GameSummary[];
  error: string | null;
  /** `quiet`: a background read. One that fails keeps a list that was read as it is. */
  load: (opts?: { force?: boolean; quiet?: boolean }) => Promise<void>;
  register: (root: string) => Promise<Result<GameSummary, string>>;
  /** The owner's click only: asks what reading a game from another folder would do, or (`confirm`) does it. */
  move: (body: MoveGameRequest) => Promise<Result<MoveGameOutcome, string>>;
}

let inFlight: Promise<void> | null = null;
/** The one forced read waiting behind `inFlight`; every forced caller in between shares it. */
let queuedForced: Promise<void> | null = null;

export const useGamesListStore = create<GamesListState>()((set, get) => ({
  status: 'idle',
  games: [],
  registered: [],
  error: null,
  load: (opts) => {
    if (inFlight) {
      if (!opts?.force) return inFlight;
      queuedForced ??= inFlight.then(() => { queuedForced = null; return get().load(opts); });
      return queuedForced;
    }
    if (!opts?.force && get().status === 'ok') return Promise.resolve();
    // A list that was read stays read while it is read again: the page under it does not start over.
    if (get().status !== 'ok') set({ status: 'loading' });
    // A server that never answers must not hold the first screen for ever.
    inFlight = tryApiFetch<unknown>(GAMES_URL, { signal: AbortSignal.timeout(UI_TIMEOUTS.floorReadReply) }).then((r) => {
      if (r.ok && isGamesList(r.data)) {
        // The same list read again keeps its identity, so the page does not draw again for nothing.
        const { games } = r.data;
        const same = JSON.stringify(games) === JSON.stringify(get().games);
        set({ status: 'ok', ...(same ? {} : { games, registered: games.filter((g) => !g.builtIn) }), error: null });
      } else if (!opts?.quiet || get().status !== 'ok') {
        set({ status: 'error', error: r.ok ? 'unexpected response shape from /api/games' : r.error });
      }
    }).finally(() => { inFlight = null; });
    return inFlight;
  },
  register: async (root) => {
    const body: RegisterGameRequest = { root };
    const send = (proof: Record<string, string> = {}) => tryApiFetch<{ game: unknown; created: boolean }>(GAMES_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...proof }, body: JSON.stringify(body),
    });
    let r = await send();
    // With `POF_OPERATOR_TOKEN` set the server asks for proof that this is the owner's page, which has only its page
    // token (any game id mints it).
    if (!r.ok && r.error.startsWith('Unauthorized')) {
      const gate = await tryApiFetch<{ token?: unknown }>(`/api/games/${encodeURIComponent(get().games[0]?.id ?? 'poof')}/status/gate`);
      if (gate.ok && typeof gate.data?.token === 'string') r = await send({ [STATUS_GATE_HEADER]: gate.data.token });
    }
    if (!r.ok) return r;
    if (!isGameSummary(r.data?.game)) return { ok: false, error: 'unexpected response shape from POST /api/games' };
    await get().load({ force: true });
    return { ok: true, data: r.data.game };
  },
  move: async (body) => {
    // The page token is one secret for every game, so any listed one mints it.
    const anchor = body.id ?? get().games.find((g) => !g.builtIn)?.id;
    if (!anchor) return { ok: false, error: 'Poof has no game that could be moved' };
    const gate = await tryApiFetch<{ token?: unknown }>(`/api/games/${encodeURIComponent(anchor)}/status/gate`);
    if (!gate.ok || typeof gate.data?.token !== 'string') return { ok: false, error: gate.ok ? 'Poof gave this page no permission to change a folder' : gate.error };
    const r = await tryApiFetch<MoveGameOutcome>(GAMES_URL, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: gate.data.token }, body: JSON.stringify(body),
    });
    if (r.ok && r.data.moved) await get().load({ force: true });
    return r;
  },
}));

/**
 * A game an agent registers, or a drive that is plugged in again, shows on an open page without a reload: the list is
 * read again when the window comes back and every `floorOtherGameCount` (30 s) while it is visible. One watcher for
 * however many parts of the page read the list.
 */
let watchers = 0;
let unwatch: (() => void) | null = null;
function watchList(): () => void {
  if (++watchers === 1) {
    const again = () => {
      const { status, load } = useGamesListStore.getState();
      if (document.visibilityState !== 'hidden' && status === 'ok') void load({ force: true, quiet: true });
    };
    const tick = setInterval(again, UI_TIMEOUTS.floorOtherGameCount);
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    unwatch = () => { clearInterval(tick); window.removeEventListener('focus', again); document.removeEventListener('visibilitychange', again); };
  }
  return () => { if (--watchers === 0) { unwatch?.(); unwatch = null; } };
}

/** Read the registered-games list, loading it once per session on first use. */
export function useGamesList(): Pick<GamesListState, 'status' | 'games' | 'registered' | 'error' | 'load'> {
  const status = useGamesListStore((s) => s.status);
  const games = useGamesListStore((s) => s.games);
  const registered = useGamesListStore((s) => s.registered);
  const error = useGamesListStore((s) => s.error);
  const load = useGamesListStore((s) => s.load);
  useEffect(() => { void load(); return watchList(); }, [load]);
  return { status, games, registered, error, load };
}
