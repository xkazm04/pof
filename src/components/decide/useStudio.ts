'use client';

/**
 * The page's reads for one game: the status snapshot (decisions; a 404 is "no status yet"), the studio
 * (explorations, requests, council runs) and the council presets, re-read on `reload()`. Plus the owner's
 * "seen" marks (highest round opened per exploration), kept in localStorage so new rounds float up in the roster,
 * and the owner's last submit time per exploration (`decisionStatus` tells a round made after it as new).
 * The page is not in the lab LRU, so plain effects with cleanup are enough.
 */
import { useCallback, useEffect, useState } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { CouncilPreset } from '@/lib/council/types';
import type { GameSummary } from '@/lib/games/gameSummary';
import { getGames, getPresets, getStatus, getStudio, type StudioRead } from './api';
import type { SeenMap } from './rosterModel';

export type StudioState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; snap: StatusSnapshot | null; studio: StudioRead; statusError?: string };

const seenKey = (gameId: string) => `pof.decide.seen.${gameId}`;
const submitKey = (gameId: string) => `pof.decide.submit.${gameId}`;

/** When this browser last submitted on each exploration (ISO time per exploration id). */
export type SubmitMap = Record<string, string>;

function readMap<T>(key: string): Record<string, T> {
  try {
    const v = JSON.parse(window.localStorage.getItem(key) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, T>) : {};
  } catch {
    return {};
  }
}
const readSeen = (gameId: string): SeenMap => readMap<number>(seenKey(gameId));

export function useGames() {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void getGames().then((r) => {
      if (cancelled) return;
      if (r.ok) setGames(r.data.games); else setError(r.error);
    });
    return () => { cancelled = true; };
  }, []);
  return { games, error };
}

export function useStudio(gameId: string | null) {
  const [state, setState] = useState<{ gameId: string | null; read: StudioState }>({ gameId, read: { kind: 'loading' } });
  if (state.gameId !== gameId) setState({ gameId, read: { kind: 'loading' } });
  const [presets, setPresets] = useState<CouncilPreset[]>([]);
  const [seen, setSeen] = useState<SeenMap>({});
  const [submits, setSubmits] = useState<SubmitMap>({});
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    void getPresets().then((r) => { if (!cancelled && r.ok) setPresets(r.data.presets); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!gameId) return;
    let cancelled = false;
    void Promise.all([getStatus(gameId), getStudio(gameId)]).then(([status, studio]) => {
      if (cancelled) return;
      setSeen(readSeen(gameId));
      setSubmits(readMap<string>(submitKey(gameId)));
      if (!studio.ok) { setState({ gameId, read: { kind: 'error', message: studio.error } }); return; }
      setState({
        gameId,
        read: { kind: 'ok', snap: status.ok ? status.data : null, studio: studio.data, ...(status.ok ? {} : { statusError: status.error }) },
      });
    });
    return () => { cancelled = true; };
  }, [gameId, nonce]);

  /** Mark an exploration's newest round as seen. */
  const markSeen = useCallback((explorationId: string, n: number) => {
    if (!gameId) return;
    setSeen((prev) => {
      if ((prev[explorationId] ?? 0) >= n) return prev;
      const next = { ...prev, [explorationId]: n };
      try { window.localStorage.setItem(seenKey(gameId), JSON.stringify(next)); } catch { /* private mode: seen marks stay in memory */ }
      return next;
    });
  }, [gameId]);

  /** Remember when the owner last submitted on an exploration (the status tells a round made after it as new). */
  const markSubmit = useCallback((explorationId: string, at: string) => {
    if (!gameId) return;
    setSubmits((prev) => {
      const next = { ...prev, [explorationId]: at };
      try { window.localStorage.setItem(submitKey(gameId), JSON.stringify(next)); } catch { /* private mode: kept in memory */ }
      return next;
    });
  }, [gameId]);

  return { read: state.gameId === gameId ? state.read : ({ kind: 'loading' } as StudioState), presets, seen, submits, reload, markSeen, markSubmit };
}
