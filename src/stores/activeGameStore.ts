'use client';

/**
 * The ACTIVE game — which workspace the lab and /status show (spark gtai-uprising-project).
 *
 * Two sources, one rule: the URL `g` param WINS on arrival (`/?g=gtai…`, `/status?g=gtai`); an
 * invalid or absent `g` falls back to this store, which remembers the last choice
 * (`pof-active-game`). Choosing a game rewrites `g` with `replaceState` — never a push, so a
 * game switch is not a history step — and every other param (the lab address `c/e/s/v`,
 * /status's `tab`/`entity`) is kept.
 *
 * Reads go through `useActiveGame()`, which serves the DEFAULT game until hydration so the
 * server render and the first client render agree (the persisted value would otherwise differ
 * on the first frame — the same gate `useLabPrefs` uses). `showAllPipelines` is a remembered
 * view preference, not transient state.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { isWellFormedGameId, type GameDef, type GameId } from '@/lib/games/types';
import { DEFAULT_GAME, GAMES, isBuiltInGameId } from '@/lib/games/registry';
import { gameDefFromSummary, type GameSummary } from '@/lib/games/gameSummary';
import { useGamesListStore } from '@/stores/gamesListStore';

/*
 * Registered games (WP-H1) reach the client as data (`useGamesListStore`). The rule for an id that is not built-in:
 * it may be REMEMBERED (persisted, or named by the URL) while the list loads, but it is SERVED only once the list
 * confirms it — until then `useActiveGame()` serves the default game, so a stale or hand-edited id never reaches a
 * view. When the list arrives, an id it does not name falls back to the default game.
 */

export interface ActiveGameState {
  gameId: GameId;
  /** Reveal off-manifest pipelines (greyed, "not in <game>"). */
  showAllPipelines: boolean;
  setGame: (id: GameId) => void;
  setShowAllPipelines: (v: boolean) => void;
}

export const useActiveGameStore = create<ActiveGameState>()(
  persist(
    (set) => ({
      gameId: DEFAULT_GAME,
      showAllPipelines: false,
      setGame: (gameId) => set({ gameId }),
      setShowAllPipelines: (showAllPipelines) => set({ showAllPipelines }),
    }),
    {
      name: 'pof-active-game',
      partialize: (s) => ({ gameId: s.gameId, showAllPipelines: s.showAllPipelines }),
      // A hand-edited / stale blob naming an unregistered game must not reach the views: a malformed id is dropped
      // here, a well-formed non-built-in one waits for the games list (`useActiveGame` serves the default meanwhile).
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<ActiveGameState>;
        return {
          ...current,
          gameId: isWellFormedGameId(p.gameId) ? p.gameId : current.gameId,
          showAllPipelines: p.showAllPipelines === true,
        };
      },
    },
  ),
);

/** The URL param that names the active game. */
export const GAME_PARAM = 'g';

/**
 * The game `search` names, or `null` for an absent / unregistered value (which never wins). `registered` = the
 * registered ids the client knows (the games list); a built-in id always parses.
 */
export function parseGameParam(search: string, registered: readonly string[] = []): GameId | null {
  const g = new URLSearchParams(search).get(GAME_PARAM);
  return isBuiltInGameId(g) || (isWellFormedGameId(g) && registered.includes(g)) ? g : null;
}

/** A well-formed `g` that is not built-in: a registered game the list has not confirmed yet. Pure. */
export function pendingGameParam(search: string): GameId | null {
  const g = new URLSearchParams(search).get(GAME_PARAM);
  return isWellFormedGameId(g) && !isBuiltInGameId(g) ? g : null;
}

/** The listed registered ids — a game listed with a `problem` included: it stays selectable so its reason can be shown. */
const registeredIds = (list: readonly GameSummary[]): string[] => list.map((g) => g.id);

/**
 * The address to write so the URL names `gameId`, or `null` when it already does. `href`'s
 * path, hash and every other param are kept. An absent `g` with the DEFAULT game is left
 * absent, so PoF's addresses stay exactly what they were before games existed.
 */
export function gameUrl(href: string, gameId: GameId): string | null {
  const url = new URL(href);
  const current = url.searchParams.get(GAME_PARAM);
  if (current === gameId) return null;
  if (current === null && gameId === DEFAULT_GAME) return null;
  url.searchParams.set(GAME_PARAM, gameId);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The game arrival lands on: a valid URL `g` wins, else the remembered one. Pure. */
export function arrivalGame(search: string, stored: GameId, registered: readonly string[] = []): GameId {
  return parseGameParam(search, registered) ?? stored;
}

const useHydrated = () => useSyncExternalStore(() => () => {}, () => true, () => false);

export interface ActiveGame {
  gameId: GameId;
  game: GameDef;
  showAllPipelines: boolean;
  hydrated: boolean;
  /** True for a game registered in code (`pof`, `gtai`). */
  builtIn: boolean;
  /** The listed summary of a registered game (with its `problem`, if any); null for a built-in. */
  summary: GameSummary | null;
}

/** The id to SERVE for a stored id: a built-in as is, a registered id once the list names it, else the default. Pure. */
export function servedGameId(stored: GameId, registered: readonly GameSummary[]): GameId {
  if (isBuiltInGameId(stored)) return stored;
  return registered.some((g) => g.id === stored) ? stored : DEFAULT_GAME;
}

/** Hydration-safe read of the active game (DEFAULT until the client has hydrated, and for an unconfirmed registered id). */
export function useActiveGame(): ActiveGame {
  const hydrated = useHydrated();
  const stored = useActiveGameStore((s) => s.gameId);
  const storedShowAll = useActiveGameStore((s) => s.showAllPipelines);
  const registered = useGamesListStore((s) => s.registered);
  const gameId = hydrated ? servedGameId(stored, registered) : DEFAULT_GAME;
  const summary = isBuiltInGameId(gameId) ? null : registered.find((g) => g.id === gameId) ?? null;
  // Memoized: a registered game's def is built from its summary, and views key memos on `game`.
  const game = useMemo(() => (isBuiltInGameId(gameId) ? GAMES[gameId] : summary ? gameDefFromSummary(summary) : GAMES[DEFAULT_GAME]), [gameId, summary]);
  return { gameId, game, showAllPipelines: hydrated && storedShowAll, hydrated, builtIn: isBuiltInGameId(gameId), summary };
}

function writeGame(gameId: GameId): void {
  const next = gameUrl(window.location.href, gameId);
  if (next) window.history.replaceState(window.history.state, '', next);
}

/**
 * Bind the URL `g` param and the store. Call ONCE per surface (the lab shell, /status).
 * Arrival: a valid `g` is adopted; an invalid one is rewritten to the remembered game. After
 * that every game change rewrites `g` in place (replace, not push).
 */
export function useActiveGameUrlSync(): void {
  useEffect(() => {
    const list = useGamesListStore.getState();
    const known = () => registeredIds(useGamesListStore.getState().registered);
    const st = useActiveGameStore.getState();
    // A `g` naming a registered game the list has not confirmed yet is adopted when the list arrives.
    let pending = pendingGameParam(window.location.search);
    const target = arrivalGame(window.location.search, st.gameId, known());
    if (target === pending) pending = null;
    if (target !== st.gameId) st.setGame(target);
    // Leave a pending `g` in the address until the list confirms it: rewriting it now to the remembered game loses it
    // when this effect runs again before the list arrives (React's dev double-run re-reads the address).
    else if (!pending) writeGame(target);
    const unsubscribe = useActiveGameStore.subscribe((s, prev) => {
      if (s.gameId !== prev.gameId) writeGame(s.gameId);
    });
    // When the registered-games list arrives: adopt a pending `g` it names; drop a remembered id it does not.
    const reconcile = () => {
      const { status, registered } = useGamesListStore.getState();
      // A list that cannot be read never confirms a pending `g`: correct the address to the game being served.
      if (status === 'error' && pending) { pending = null; writeGame(useActiveGameStore.getState().gameId); return; }
      if (status !== 'ok') return;
      const ids = registeredIds(registered);
      const g = pending;
      pending = null;
      if (g && ids.includes(g)) { useActiveGameStore.getState().setGame(g); return; }
      const current = useActiveGameStore.getState().gameId;
      if (!isBuiltInGameId(current) && !ids.includes(current)) useActiveGameStore.getState().setGame(DEFAULT_GAME);
      // A pending `g` the list does not name was left in the address on arrival: correct it now.
      else if (g) writeGame(current);
    };
    const unsubscribeList = useGamesListStore.subscribe((s, prev) => { if (s.status !== prev.status || s.registered !== prev.registered) reconcile(); });
    reconcile();
    void list.load();
    // Back/Forward onto an entry written under another game re-adopts that entry's game.
    const onPop = () => {
      const g = parseGameParam(window.location.search, known());
      const current = useActiveGameStore.getState().gameId;
      if (g && g !== current) useActiveGameStore.getState().setGame(g);
      // An entry with no (or an unregistered) g keeps the current game: rewrite the address to name it.
      else if (!g) writeGame(current);
    };
    window.addEventListener('popstate', onPop);
    return () => { unsubscribe(); unsubscribeList(); window.removeEventListener('popstate', onPop); };
  }, []);
}
