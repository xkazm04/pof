'use client';

/** One option whole, fetched when the owner opens it (the Hall's read carries only the start of it). */
import { useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import type { OptionDetail } from '@/lib/decision-studio/optionDetail';

export type DetailState = { at: 'loading' } | { at: 'ready'; data: OptionDetail } | { at: 'failed'; why: string };

export function useOptionDetail(gameId: string, variantId: string | undefined): DetailState {
  const [state, setState] = useState<{ id?: string; s: DetailState }>({ s: { at: 'loading' } });
  useEffect(() => {
    if (!variantId) return;
    let live = true;
    void tryApiFetch<OptionDetail>(`/api/games/${encodeURIComponent(gameId)}/studio/option?variant=${encodeURIComponent(variantId)}`).then((r) => {
      if (live) setState({ id: variantId, s: r.ok ? { at: 'ready', data: r.data } : { at: 'failed', why: r.error } });
    });
    return () => { live = false; };
  }, [gameId, variantId]);
  return state.id === variantId ? state.s : { at: 'loading' };
}
