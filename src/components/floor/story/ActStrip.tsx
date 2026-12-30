'use client';

/** The acts of the board on a phone, one shown at a time. It stays on top while the act scrolls, with the act shown in view. */
import { useLayoutEffect, useRef } from 'react';
import { count, type Column } from './model';
import s from './Story.module.css';

export function ActStrip({ columns, shown, onAct }: { columns: readonly Column[]; shown: number; onAct: (id: string | null) => void }) {
  const strip = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = strip.current, on = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    // Only sideways: `scrollIntoView` would move the page too.
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [shown]);
  return (
    <nav ref={strip} className={s.strip} aria-label="Acts">
      {columns.map((c, i) => (
        <button key={c.id ?? ''} type="button" aria-pressed={i === shown} onClick={() => onAct(c.id)}>
          <b>{c.title}</b><small>{count(c.count, 'quest')}</small>
        </button>
      ))}
    </nav>
  );
}
