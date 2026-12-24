'use client';

/**
 * The one tip of a board or grid: the mark under the pointer or the keyboard. One for all of them, since a tooltip of its
 * own on each of 800 buttons costs state and effects per mark; it reads the mark's accessible name, so both say the same.
 */
import { useEffect, useState, type RefObject } from 'react';
import s from './Tip.module.css';

interface Shown { text: string; x: number; y: number; below: boolean }
const HALF = 150;

export function Tip({ boardRef, selector, role }: {
  boardRef: RefObject<HTMLElement | null>;
  /** What has a tip. */
  selector: string;
  /** `data-role` of the tip. */
  role: string;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    const box = boardRef.current;
    if (!box) return;
    const show = (e: Event) => {
      const el = (e.target as Element).closest?.(selector);
      if (!el) { setShown(null); return; }
      const r = el.getBoundingClientRect(), wide = document.documentElement.clientWidth;
      const below = r.top < 90;
      setShown({ text: el.getAttribute('aria-label') ?? '', x: Math.max(HALF + 6, Math.min(wide - HALF - 6, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const hide = () => setShown(null);
    box.addEventListener('pointerover', show);
    box.addEventListener('focusin', show);
    box.addEventListener('pointerleave', hide);
    box.addEventListener('focusout', hide);
    box.addEventListener('scroll', hide);
    return () => {
      box.removeEventListener('pointerover', show);
      box.removeEventListener('focusin', show);
      box.removeEventListener('pointerleave', hide);
      box.removeEventListener('focusout', hide);
      box.removeEventListener('scroll', hide);
    };
  }, [boardRef, selector]);
  if (!shown) return null;
  // Said to a screen reader by the mark's own name already.
  return <div className={s.tip} data-role={role} data-below={shown.below || undefined} aria-hidden="true" style={{ left: shown.x, top: shown.y }}>{shown.text}</div>;
}
