'use client';
// The shelf page's shared client state: the page's stage, its catalog and games, the 18+ unlock, and the
// door to the window stack. Server-rendered pages put <ShelfRuntime> around their content; islands read
// this with useShelf().
import { createContext, useContext } from 'react';
import type { HandoffContext } from '../agent/handoff';
import type { Catalog } from '../format';
import type { LayerKey } from '../layers/types';
import type { ShelfGame, Stage } from '../types';

/** What the window stack tells the store (stage C): the 18+ gate passed, or a tag was picked in a game. */
export type ShelfEvent = { readonly type: 'adult' } | { readonly type: 'tag'; readonly tag: string };

export interface ShelfContextValue {
  readonly stage: Stage;
  readonly catalog: Catalog;
  readonly games: ReadonlyMap<string, ShelfGame>;
  readonly adult: boolean;
  /** Hide the adult games again (the 18+ button when unlocked). Unlocking goes through the gate. */
  lockAdult(): void;
  open(key: LayerKey, arg: string, origin?: Element | null): void;
  /** Subscribe to window-stack events; returns the unsubscribe. */
  on(listener: (e: ShelfEvent) => void): () => void;
  /**
   * Narrow what the page's `data-act="agent"` buttons hand to the agent while an island knows more than the page
   * (the store with one genre filtered). `undefined` restores the page's own context.
   */
  setAgentSource(source: HandoffContext | undefined): void;
}

export const ShelfContext = createContext<ShelfContextValue | null>(null);

export function useShelf(): ShelfContextValue {
  const v = useContext(ShelfContext);
  if (!v) throw new Error('useShelf() outside <ShelfRuntime>');
  return v;
}
