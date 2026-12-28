'use client';

/**
 * The one tip of a board or grid: the mark under the pointer or the keyboard. One for all of them, since a tooltip of its
 * own on each of 800 buttons costs state and effects per mark; it reads the mark's accessible name, so both say the same.
 */
import { useEffect, useState, type RefObject } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import s from './Tip.module.css';

interface Shown { text: string; x: number; y: number; below: boolean }
const HALF = 150;

export function Tip({ boardRef, selector, rest, role }: {
  boardRef: RefObject<HTMLElement | null>;
  /** What has a tip. */
  selector: string;
  /**
   * What a mark that shows its own name says beside it. Such a tip stands over the names around, so it waits until the
   * pointer or the keyboard rests there. Nothing for a mark without a name: its tip comes at once.
   */
  rest?: (el: Element) => string | undefined;
  /** `data-role` of the tip. */
  role: string;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    const box = boardRef.current;
    if (!box) return;
    let timer: ReturnType<typeof setTimeout> | undefined, at: Element | null = null;
    const hide = () => { clearTimeout(timer); at = null; setShown(null); };
    const place = (el: Element, text: string) => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect(), wide = document.documentElement.clientWidth;
      const below = r.top < 90;
      setShown({ text, x: Math.max(HALF + 6, Math.min(wide - HALF - 6, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const show = (e: Event) => {
      const el = (e.target as Element).closest?.(selector);
      // The parts of one mark say its pointer came over each of them.
      if (el && el === at) return;
      hide();
      if (!el) return;
      at = el;
      const beside = rest?.(el);
      if (beside === undefined) place(el, el.getAttribute('aria-label') ?? '');
      else timer = setTimeout(() => place(el, beside), UI_TIMEOUTS.nameTipRest);
    };
    box.addEventListener('pointerover', show);
    box.addEventListener('focusin', show);
    box.addEventListener('pointerleave', hide);
    box.addEventListener('focusout', hide);
    box.addEventListener('scroll', hide);
    // What is pressed is told beside the board; the tip would lie over it.
    box.addEventListener('click', hide);
    return () => {
      clearTimeout(timer);
      box.removeEventListener('pointerover', show);
      box.removeEventListener('focusin', show);
      box.removeEventListener('pointerleave', hide);
      box.removeEventListener('focusout', hide);
      box.removeEventListener('scroll', hide);
      box.removeEventListener('click', hide);
    };
  }, [boardRef, selector, rest]);
  if (!shown) return null;
  // Said to a screen reader by the mark's own name already.
  return <div className={s.tip} data-role={role} data-below={shown.below || undefined} aria-hidden="true" style={{ left: shown.x, top: shown.y }}>{shown.text}</div>;
}
