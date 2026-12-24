'use client';

/**
 * An answer typed on this page while it still took answers, and never sent: it sits in this tab's sessionStorage under
 * `pof:art-draft:<game>:<round>`. It is shown, and goes only when the owner dismisses it.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react';

export interface OldAnswer { verdict?: string; comment?: string }

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function readRaw(key: string): string {
  try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; }
}

function parse(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** The kept answers that hold a word or a text, by picture id. */
export function useOldDraft(gameId: string, round: string): { kept: Record<string, OldAnswer>; dismiss: (id: string) => void } {
  const key = `pof:art-draft:${gameId}:${round}`;
  const raw = useSyncExternalStore(subscribe, () => readRaw(key), () => '');
  const kept = useMemo(() => {
    const out: Record<string, OldAnswer> = {};
    for (const [id, a] of Object.entries(parse(raw))) {
      const { verdict, comment } = (a ?? {}) as Record<string, unknown>;
      const word = typeof verdict === 'string' ? verdict : '';
      const text = typeof comment === 'string' ? comment.trim() : '';
      if (word || text) out[id] = { ...(word ? { verdict: word } : {}), ...(text ? { comment: text } : {}) };
    }
    return out;
  }, [raw]);
  const dismiss = useCallback((id: string) => {
    const rest = parse(readRaw(key));
    delete rest[id];
    try {
      if (Object.keys(rest).length) sessionStorage.setItem(key, JSON.stringify(rest));
      else sessionStorage.removeItem(key);
    } catch { return; /* storage refused: the text stays on screen */ }
    listeners.forEach((l) => l());
  }, [key]);
  return { kept, dismiss };
}
