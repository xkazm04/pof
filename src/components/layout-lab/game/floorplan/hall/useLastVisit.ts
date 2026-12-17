'use client';

/**
 * When the owner last looked at this game's Floor Plan: read ONCE when the page mounts (so the "since your last visit"
 * band holds still while they read it) and written when the page hides, is suspended or unmounts. `null` = first visit.
 */
import { useState } from 'react';
import { useSuspendableEffect } from '@/hooks/useSuspend';

export const lastVisitKey = (gameId: string) => `poof.floorplan.lastVisit.${gameId}`;

function read(gameId: string): string | null {
  if (typeof window === 'undefined') return null;
  try { return window.localStorage.getItem(lastVisitKey(gameId)); } catch { return null; }
}

export function useLastVisit(gameId: string): string | null {
  const [state, setState] = useState(() => ({ gameId, at: read(gameId) }));
  if (state.gameId !== gameId) setState({ gameId, at: read(gameId) });
  useSuspendableEffect(() => {
    const write = () => { try { window.localStorage.setItem(lastVisitKey(gameId), new Date().toISOString()); } catch { /* storage off: every visit is a first visit */ } };
    const onVis = () => { if (document.visibilityState === 'hidden') write(); };
    window.addEventListener('pagehide', write);
    document.addEventListener('visibilitychange', onVis);
    return () => { window.removeEventListener('pagehide', write); document.removeEventListener('visibilitychange', onVis); write(); };
  }, [gameId]);
  return state.gameId === gameId ? state.at : null;
}
