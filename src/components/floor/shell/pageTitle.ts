'use client';

/**
 * The browser tab names the place: "Rivet · Characters · RTAI: Uprising · Poof". Next writes the page's own title when
 * its metadata arrives, which can be later than ours; an observer puts the place back. `null` = leave the title alone.
 */
import { useEffect } from 'react';
import type { FloorAt } from '@/lib/floor/url';

/** "<place> · <where it is> · Poof", without the parts that are not known. */
export const poofTitle = (...parts: readonly (string | null | undefined)[]): string => [...parts, 'Poof'].filter(Boolean).join(' \u00B7 ');

export function placeTitle(at: FloorAt, game: string, room?: string, item?: string): string {
  const place = at.layer === 'plan' ? ['Floor Plan'] : at.layer === 'hall' ? ['The Hall'] : [at.layer === 'item' ? item : undefined, room ?? at.room];
  return poofTitle(...place, game);
}

export function usePageTitle(title: string | null): void {
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    const put = () => { if (document.title !== title) document.title = title; };
    put();
    const el = document.querySelector('title');
    const mo = el ? new MutationObserver(put) : null;
    if (el) mo?.observe(el, { childList: true, characterData: true, subtree: true });
    return () => {
      mo?.disconnect();
      if (document.title === title) document.title = before;
    };
  }, [title]);
}
