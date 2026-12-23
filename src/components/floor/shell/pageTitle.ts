'use client';

/**
 * The browser tab names the place: "Rivet · Characters · RTAI: Uprising · Poof". The lab's activity chip writes the
 * same title when work runs or ends ("(Running) <the title it found>"), so its prefix is kept and only the name after
 * it is ours; an observer puts the place back when the chip rewrites the title. `null` = leave the title alone.
 */
import { useEffect } from 'react';
import type { FloorAt } from '@/lib/floor/url';

const PREFIX = /^\([^)]*\) /;

/** "<place> · <where it is> · Poof", without the parts that are not known. */
export const poofTitle = (...parts: readonly (string | null | undefined)[]): string => [...parts, 'Poof'].filter(Boolean).join(' \u00B7 ');

export function placeTitle(at: FloorAt, game: string, room?: string, item?: string): string {
  const place = at.layer === 'plan' ? ['Floor Plan'] : at.layer === 'hall' ? ['The Hall'] : [at.layer === 'item' ? item : undefined, room ?? at.room];
  return poofTitle(...place, game);
}

export function usePageTitle(title: string | null): void {
  useEffect(() => {
    if (!title) return;
    const before = document.title.replace(PREFIX, '');
    const put = () => {
      const want = `${PREFIX.exec(document.title)?.[0] ?? ''}${title}`;
      if (document.title !== want) document.title = want;
    };
    put();
    const el = document.querySelector('title');
    const mo = el ? new MutationObserver(put) : null;
    if (el) mo?.observe(el, { childList: true, characterData: true, subtree: true });
    return () => {
      mo?.disconnect();
      if (document.title.endsWith(title)) document.title = `${document.title.slice(0, -title.length)}${before}`;
    };
  }, [title]);
}
