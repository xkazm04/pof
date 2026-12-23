'use client';

import { createContext, useContext, useEffect } from 'react';

// ── Context ─────────────────────────────────────────────────────────────────

/**
 * SuspendContext — signals whether a module tree is suspended (hidden in LRU).
 *
 * When `true`, the subtree should pause timers and periodic side effects and skip API polling
 * (`useSuspendableEffect`). Nothing provides it today, so every pane counts as visible.
 */
export const SuspendContext = createContext<boolean>(false);

/**
 * Returns whether the current component tree is suspended (hidden in LRU cache).
 */
export function useIsSuspended(): boolean {
  return useContext(SuspendContext);
}

// ── Suspendable effect ──────────────────────────────────────────────────────

/**
 * Like `useEffect`, but the effect only runs when the module is NOT suspended.
 * When the module becomes suspended, the cleanup function is called.
 * When it becomes active again, the effect re-runs.
 *
 * Use this for timers, polling, and other ongoing side effects that should
 * pause when the module is hidden.
 */
export function useSuspendableEffect(
  effect: () => void | (() => void),
  deps: React.DependencyList,
): void {
  const suspended = useContext(SuspendContext);

  useEffect(() => {
    if (suspended) return;
    return effect();
    // Include suspended in deps so effect re-runs on resume
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suspended, ...deps]);
}
