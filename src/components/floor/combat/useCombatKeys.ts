'use client';

/** The Combat lab's keys, through the one keymap (`room` scope, `combat` surface). Arrows walk the grid, headings included. */
import type { RefObject } from 'react';
import { useFloorKeys, type KeyHandlers } from '../keys';

export interface CombatKeyOptions {
  boardRef: RefObject<HTMLDivElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  back: () => void;
  /** The next pair of the list being gone through. */
  step: (dir: 1 | -1) => void;
  /** Enter in the search field. */
  pickFirst: () => void;
}

const STEP: Record<string, readonly [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/** The element one step away from `from`; rows and columns are counted from -1, the headings. */
export function moveFrom(box: HTMLElement, from: HTMLElement, key: string): HTMLElement | null {
  const r = Number(from.dataset.r), c = Number(from.dataset.c);
  const at = (row: number, col: number) => box.querySelector<HTMLElement>(`[data-r="${row}"][data-c="${col}"]`);
  if (key === 'Home') return at(r, r < 0 ? 0 : -1);
  if (key === 'End') { const row = box.querySelectorAll<HTMLElement>(`[data-r="${r}"]`); return row[row.length - 1] ?? null; }
  const step = STEP[key];
  return step ? at(r + step[0], c + step[1]) : null;
}

export function useCombatKeys(o: CombatKeyOptions): void {
  const h: KeyHandlers = {
    'combat.back': () => o.back(),
    'combat.next': () => o.step(1),
    'combat.prev': () => o.step(-1),
    'combat.search': () => { o.inputRef.current?.focus(); o.inputRef.current?.select(); },
    'combat.activate': () => {
      const el = document.activeElement;
      if (el === o.inputRef.current) o.pickFirst();
      else if (el instanceof HTMLElement) el.click();
    },
    'combat.move': (_b, e) => {
      const box = o.boardRef.current, cur = document.activeElement;
      if (!box) return;
      const on = cur instanceof HTMLElement && box.contains(cur) && cur.hasAttribute('data-r');
      const next = on ? moveFrom(box, cur, e.key) : box.querySelector<HTMLElement>('[tabindex="0"]');
      next?.focus();
      next?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    },
  };
  h['combat.ends'] = h['combat.move'];
  useFloorKeys({ scopes: ['map', 'room'], surfaces: { room: 'combat' } }, h);
}
