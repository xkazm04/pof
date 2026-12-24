'use client';

import { useSyncExternalStore } from 'react';
import { onePaneNow } from '../hall/onePane';

function subscribeWidth(cb: () => void): () => void {
  const m = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 720px)') : null;
  m?.addEventListener('change', cb);
  return () => m?.removeEventListener('change', cb);
}
/** One pane at a time (a phone). */
export const usePhone = (): boolean => useSyncExternalStore(subscribeWidth, onePaneNow, () => false);
