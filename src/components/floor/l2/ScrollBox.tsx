'use client';

/**
 * A scrolling region that says when there is more: a fade over the last line and a "More" button, both gone at the
 * end. Text in a fixed-height column is never cut mid-line without a cue. Without a ResizeObserver (tests) it is a
 * plain scroller. `label` names what continues ("More lore").
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../media/Icon';
import r from './Record.module.css';

export function ScrollBox({ children, label = 'More', className }: { children: ReactNode; label?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const check = useCallback(() => {
    const el = box.current;
    if (el) setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 6);
  }, []);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    if (box.current) ro.observe(box.current);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, [check]);
  return (
    <div className={[r.scrollBox, className ?? ''].join(' ')} data-more={more || undefined}>
      <div ref={box} className={r.scroller} onScroll={check}><div ref={inner}>{children}</div></div>
      {more ? (
        <button type="button" className={r.more} onClick={() => box.current?.scrollBy({ top: box.current.clientHeight * 0.8, behavior: 'smooth' })}>
          {label}<Icon name="more" size={14} />
        </button>
      ) : null}
    </div>
  );
}
