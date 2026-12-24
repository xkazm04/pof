'use client';

/**
 * Rows, cards and block titles the owner can point at. An element says which one it is with `data-part`; a press or a
 * tap on it chooses it (links, buttons and selected text are left alone), and the choice is in the address. The area is
 * one Tab stop: the arrow keys walk it, Enter chooses, Esc takes the choice out before it leaves the page. What is
 * chosen is named on one line at the foot of the Desk, outside every scrolling region: inside one it fades with the last
 * lines and sits under the "More" button.
 */
import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { partIn, type PagePart } from '@/lib/floor/parts';
import { useFloorKeys } from '../keys';
import { thoughtMemory, useCanHand } from '../thoughts/thoughtMemory';
import { usePart } from './usePart';
import s from './PartArea.module.css';

const OWN_USE = 'a, button, input, select, textarea, label, summary, audio, video';

export function PartArea({ gameId, parts, children }: { gameId: string; parts: readonly PagePart[]; children: ReactNode }) {
  const [value, choose] = usePart();
  const canHand = useCanHand(gameId);
  const box = useRef<HTMLDivElement>(null);
  const last = useRef<string>('');
  const [foot, setFoot] = useState<Element | null>(null);
  const part = partIn(parts, value);
  const all = () => Array.from(box.current?.querySelectorAll<HTMLElement>('[data-part]') ?? []);
  const focused = () => { const el = document.activeElement; return el instanceof HTMLElement && el.dataset.part && box.current?.contains(el) ? el : null; };
  const flip = (el: HTMLElement) => choose(el.dataset.part === value ? null : el.dataset.part ?? null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const sync = () => {
      const list = all();
      const stop = list.find((x) => x.dataset.part === last.current) ?? list.find((x) => x.dataset.part === value) ?? list[0];
      for (const x of list) {
        const on = x.dataset.part === value;
        x.tabIndex = x === stop ? 0 : -1;
        x.toggleAttribute('data-chosen', on);
        if (on) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current');
      }
    };
    sync();
    // A sheet changes what it shows on its own (another rank, other odds).
    const seen = new MutationObserver(sync);
    seen.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-part'] });
    return () => seen.disconnect();
  });
  useLayoutEffect(() => setFoot(box.current?.closest('[data-testid="floor-l2"]') ?? null), []);
  // A link that names a part opens with it in view, and the line at the foot does not cover what was just chosen.
  useLayoutEffect(() => {
    if (value) all().find((x) => x.dataset.part === value)?.scrollIntoView?.({ block: 'nearest' });
  }, [value, foot]);

  const walk = (by: number) => {
    const on = focused();
    if (!on) return undefined;
    return () => { const list = all(); list[Math.max(0, Math.min(list.length - 1, list.indexOf(on) + by))]?.focus(); };
  };
  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'diagram' } }, {
    get 'diagram.up'() { return walk(-1); },
    get 'diagram.left'() { return walk(-1); },
    get 'diagram.down'() { return walk(1); },
    get 'diagram.right'() { return walk(1); },
    get 'diagram.select'() { const on = focused(); return on ? () => flip(on) : undefined; },
    get 'diagram.clear'() { return value ? () => choose(null) : undefined; },
  });

  const press = (e: MouseEvent) => {
    const at = e.target as Element;
    if (at.closest(OWN_USE) || window.getSelection()?.toString()) return;
    const el = at.closest<HTMLElement>('[data-part]');
    if (el) flip(el);
  };
  const kept = (e: { target: EventTarget }) => {
    const name = (e.target as HTMLElement).dataset.part;
    if (name) { last.current = name; for (const x of all()) x.tabIndex = x === e.target ? 0 : -1; }
  };
  const line = value ? (
    <div className={s.chosen} data-role="l2-chosen">
      <p role="status">{part ? <><b>Chosen:</b> {part.name}</> : `The ${value.split(':')[0]} this link names is not in this record now.`}</p>
      {part && canHand ? <button type="button" onClick={() => thoughtMemory.tell(gameId)}>Tell an agent about this {part.type}</button> : null}
      <button type="button" onClick={() => choose(null)}>Clear the choice</button>
    </div>
  ) : null;
  return (
    <div ref={box} className={s.area} onClick={press} onFocus={kept}>
      {children}
      {line && foot ? createPortal(line, foot) : line}
    </div>
  );
}

/** A strip of figures is drawn by the shared parts: each tile is marked here, by its label. */
export function StatMarks({ labels, marks, children }: { labels: readonly string[]; marks: readonly string[]; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const free = [...marks.keys()];
    for (const dt of box.current?.querySelectorAll('dt') ?? []) {
      const at = free.findIndex((i) => labels[i] === dt.textContent);
      if (at >= 0) { dt.parentElement?.setAttribute('data-part', marks[free[at]]); free.splice(at, 1); }
    }
  });
  return <div ref={box} className={s.area}>{children}</div>;
}
