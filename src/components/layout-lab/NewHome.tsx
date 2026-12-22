'use client';

import { useSyncExternalStore } from 'react';
import { useReducedMotion } from 'framer-motion';
import { usePofBridge } from '@/hooks/usePofBridge';
import { useProjectStore } from '@/stores/projectStore';
import { LayoutLab } from './LayoutLab';
import { Skeleton } from './ui/Skeleton';

/**
 * Root wrapper. Calls usePofBridge() so the bridge-status strip in LayoutLab connects
 * when running inside the real app, and waits for the persisted stores before the lab's
 * first paint. There is no setup gate: games come from the game registry (a game is
 * brought in with `poof_game_register`), so the lab opens on the active game's Floor
 * Plan. The legacy SetupWizard gate was deleted with the legacy shell (2026-12-22).
 */
export function NewHome() {
  usePofBridge();

  // Wait for Zustand persist to finish rehydrating (onFinishHydration + the real
  // hasHydrated() flag) rather than assuming localStorage is synchronous, so an async
  // persistence backend later cannot paint the lab over a half-loaded project.
  const hydrated = useSyncExternalStore(
    (onStoreChange) => useProjectStore.persist.onFinishHydration(onStoreChange),
    () => useProjectStore.persist.hasHydrated(),
    () => false,
  );

  if (!hydrated) return <NewHomeSkeleton />;

  return <LayoutLab />;
}

/**
 * Lightweight first-paint skeleton shown while Zustand persist rehydrates — a hint of
 * the lab shell (header bar + catalog rail + work canvas) instead of a bare blank div,
 * so the app reads as "loading" rather than broken. Blueprint-themed (prefs haven't
 * rehydrated yet). Shimmer freezes under reduced motion.
 */
function NewHomeSkeleton() {
  const reduce = useReducedMotion();
  return (
    <div
      data-theme="blueprint"
      data-lab-root=""
      data-testid="new-home-skeleton"
      aria-busy="true"
      style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--lab-bg)' }}
    >
      {/* header bar */}
      <div style={{ flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 24px', borderBottom: '1px solid var(--lab-line)', background: 'var(--lab-panel)' }}>
        <Skeleton reduce={!!reduce} width={120} height={16} />
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} reduce={!!reduce} width={72} height={28} radius={6} />)}
        </div>
      </div>
      {/* body: rail + canvas */}
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '260px 1fr' }}>
        <div style={{ borderRight: '1px solid var(--lab-line)', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} reduce={!!reduce} width="100%" height={18} />)}
        </div>
        <div style={{ padding: '28px 36px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Skeleton reduce={!!reduce} width={280} height={30} />
          <Skeleton reduce={!!reduce} width="60%" height={16} />
          <Skeleton reduce={!!reduce} width="100%" height={220} radius={12} style={{ marginTop: 12 }} />
        </div>
      </div>
    </div>
  );
}
