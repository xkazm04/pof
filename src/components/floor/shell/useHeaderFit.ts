'use client';

/**
 * What of the header fits. The game switcher tries `full`, `open`, `titles`, then `menu`; the breadcrumb tries every
 * level, then without its wing, then with the room as a mark. The first pair that leaves the breadcrumb its share of
 * the header and every name in it whole is kept: the levels between give way before the switcher does. Only when
 * nothing fits does the way back to the plan become an arrow too (`noroot`) and the name take a second line; a name still
 * cut then says itself in its hint. Measured again when a font arrives: it is wider than its stand-in.
 */
import { useLayoutEffect, type RefObject } from 'react';

export const GAME_MODES = ['full', 'open', 'titles', 'menu'] as const;
export type GameMode = (typeof GAME_MODES)[number];
const CRUMB_MODES = ['all', 'nowing', 'noroom'] as const;

/** The width the brand and the breadcrumb keep, in px. */
export const crumbShare = (header: number): number => Math.round(Math.max(230, Math.min(560, header * 0.17)));

const cut = (el: Element): boolean => el.scrollWidth > el.clientWidth + 1;
function whole(brand: HTMLElement): boolean {
  const crumbs = brand.querySelector('[data-part="crumbs"]');
  return !crumbs || (!cut(crumbs) && ![...crumbs.querySelectorAll('button, [aria-current="page"]')].some(cut));
}

export function fitGames(el: HTMLElement, first: GameMode = 'full'): GameMode {
  const brand = el.querySelector<HTMLElement>('[data-part="brand"]');
  for (const m of GAME_MODES.slice(GAME_MODES.indexOf(first))) {
    el.dataset.games = m;
    el.dataset.crumbs = 'all';
    if (!brand) return m;
    // The one button is the last resort: its breadcrumb still shows every level that fits, whatever share is left.
    if (m !== 'menu' && (brand.clientWidth < crumbShare(el.clientWidth) || el.scrollWidth > el.clientWidth + 1)) continue;
    for (const c of CRUMB_MODES) {
      el.dataset.crumbs = c;
      if (whole(brand)) return m;
    }
  }
  el.dataset.crumbs = 'noroot';
  return 'menu';
}

export function useHeaderFit(ref: RefObject<HTMLElement | null>, pending: boolean, content: string): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const first: GameMode = pending ? 'titles' : 'full';
    fitGames(el, first);
    if (typeof ResizeObserver !== 'function') return;
    const refit = () => { fitGames(el, first); };
    const ro = new ResizeObserver(refit);
    ro.observe(el);
    // The brand too: on a phone it narrows when the game's other views arrive beside it.
    for (const part of el.querySelectorAll('[data-part="tools"], [data-part="brand"]')) ro.observe(part);
    document.fonts?.addEventListener?.('loadingdone', refit);
    return () => { ro.disconnect(); document.fonts?.removeEventListener?.('loadingdone', refit); };
  }, [ref, pending, content]);
}
