'use client';

/**
 * How much of the game switcher fits: tries `full`, `open`, `titles`, then `menu`, and keeps the first that leaves
 * the breadcrumb its share of the header. The share depends on the header's width alone, not on the open place, so
 * the switcher does not change shape when a room or a record opens.
 */
import { useLayoutEffect, type RefObject } from 'react';

export const GAME_MODES = ['full', 'open', 'titles', 'menu'] as const;
export type GameMode = (typeof GAME_MODES)[number];

/** The width the brand and the breadcrumb keep, in px. */
export const crumbShare = (header: number): number => Math.round(Math.max(230, Math.min(560, header * 0.2)));

export function fitGames(el: HTMLElement, first: GameMode = 'full'): GameMode {
  const brand = el.querySelector<HTMLElement>('[data-part="brand"]');
  for (const m of GAME_MODES.slice(GAME_MODES.indexOf(first))) {
    el.dataset.games = m;
    if (!brand || (brand.clientWidth >= crumbShare(el.clientWidth) && el.scrollWidth <= el.clientWidth + 1)) return m;
  }
  return 'menu';
}

export function useHeaderFit(ref: RefObject<HTMLElement | null>, pending: boolean, content: string): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const first: GameMode = pending ? 'titles' : 'full';
    fitGames(el, first);
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => { fitGames(el, first); });
    ro.observe(el);
    const tools = el.querySelector('[data-part="tools"]');
    if (tools) ro.observe(tools);
    return () => ro.disconnect();
  }, [ref, pending, content]);
}
