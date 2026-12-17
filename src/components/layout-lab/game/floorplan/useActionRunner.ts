'use client';

import { useCallback, useState } from 'react';
import type { GameStatus, OwnerActionBody } from './useGameStatus';

/**
 * One control group's click state: which control is sending, and the refusal of the last one (with a retry that sends
 * the same body again). Nothing on screen changes until the snapshot does.
 */
export function useActionRunner(act: GameStatus['act']) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; key: string; body: OwnerActionBody } | null>(null);
  const run = useCallback(async (key: string, body: OwnerActionBody): Promise<boolean> => {
    setBusy(key);
    setError(null);
    const r = await act(body);
    setBusy(null);
    if (!r.ok) setError({ message: r.error, key, body });
    return r.ok;
  }, [act]);
  const retry = useCallback(() => { if (error) void run(error.key, error.body); }, [error, run]);
  return { busy, error, run, retry, dismiss: useCallback(() => setError(null), []) };
}
export type ActionRunner = ReturnType<typeof useActionRunner>;
