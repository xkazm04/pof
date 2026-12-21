'use client';

/**
 * The Stripboard's keys, bound through the one keymap (`room` scope; the `lore` surface, and `lorerecord` while a full record is open): search, the walk over missing
 * cells, movement in the grid, opening, and the Esc ladder (sources, record, search text, selection, filters, back).
 */
import type { RefObject } from 'react';
import { useFloorKeys, type KeyHandlers } from '../keys';
import { cellOf, moveFrom } from './nav';
import type { HotStore } from './hot';

export interface LoreKeyOptions {
  boardRef: RefObject<HTMLDivElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  hot: HotStore;
  selected: boolean;
  focusCell: (el: HTMLElement) => void;
  activate: (el: HTMLElement) => void;
  next: (dir: 1 | -1) => void;
  /** O on the board, or null when nothing is selected. */
  open: (() => void) | null;
  /** A full record's slice of the board. */
  sliceRef: RefObject<HTMLDivElement | null>;
  /** O in a full record. */
  recordOpen: (() => void) | null;
  /** Each rung of the Esc ladder that has something to do, else null. */
  leaveRecord: (() => void) | null;
  /** `[` and `]` on a full record: the previous or next record of its kind. */
  stepRecord: (dir: 1 | -1) => void;
  clearSearch: (() => void) | null;
  clearSelection: (() => void) | null;
  clearFilters: (() => void) | null;
  back: (() => void) | null;
  closeSources: (() => void) | null;
}

export function useLoreKeys(o: LoreKeyOptions): { submitSearch: () => void } {
  const move = (key: string) => {
    const box = o.boardRef.current;
    if (!box) return;
    const cur = cellOf(document.activeElement);
    const start = cur && box.contains(cur) ? cur : box.querySelector<HTMLElement>('[tabindex="0"][data-z]');
    if (!start) return;
    if (start !== cur) { start.focus(); return; }
    const next = moveFrom(box, start, key);
    if (!next) return;
    o.focusCell(next);
    const z = next.dataset.z;
    if (o.selected && z !== 'h' && z !== 'e') o.activate(next);
    if (z === 'e' || z === 'h') o.hot.set(Number(next.dataset.i));
  };
  const submitSearch = () => {
    const c = o.boardRef.current?.querySelector<HTMLElement>('[data-r] [data-z="n"]');
    if (c) { o.focusCell(c); o.activate(c); }
  };

  const h: KeyHandlers = {};
  if (o.leaveRecord) {
    const leave = o.leaveRecord;
    h['lore.back'] = leave;
    h['lore.prevRecord'] = () => o.stepRecord(-1);
    h['lore.nextRecord'] = () => o.stepRecord(1);
    if (o.recordOpen) h['lore.open'] = o.recordOpen;
    h['lore.activate'] = () => { const el = document.activeElement; if (el instanceof HTMLElement) el.click(); };
    h['lore.move'] = h['lore.page'] = h['lore.ends'] = (_b, e) => {
      const box = o.sliceRef.current, cur = cellOf(document.activeElement);
      if (!box) return;
      const next = cur && box.contains(cur) ? moveFrom(box, cur, e.key) : box.querySelector<HTMLElement>('[tabindex="0"][data-z]');
      next?.focus();
      if (next?.dataset.z === 'e' || next?.dataset.z === 'h') next.scrollIntoView?.({ block: 'nearest' });
    };
  } else {
    h['lore.search'] = () => { o.inputRef.current?.focus(); o.inputRef.current?.select(); };
    h['lore.nextHole'] = () => o.next(1);
    h['lore.prevHole'] = () => o.next(-1);
    h['lore.activate'] = () => {
      const el = document.activeElement;
      if (el === o.inputRef.current) { submitSearch(); return; }
      const c = cellOf(el);
      if (c && o.boardRef.current?.contains(c)) o.activate(c);
      else if (el instanceof HTMLElement && o.boardRef.current?.closest('[data-lore-root]')?.contains(el)) el.click();
    };
    h['lore.move'] = (_b, e) => move(e.key);
    h['lore.page'] = (_b, e) => move(e.key);
    h['lore.ends'] = (_b, e) => move(e.key);
    if (o.open) h['lore.open'] = o.open;
    if (o.clearSearch || o.clearSelection || o.clearFilters || o.back) {
      h['lore.back'] = () => {
        if (o.clearSearch && document.activeElement === o.inputRef.current) { o.clearSearch(); return; }
        (o.clearSelection ?? o.clearFilters ?? o.back)?.();
      };
    }
  }
  if (o.closeSources) h['dialog.close'] = o.closeSources;
  useFloorKeys({ scopes: o.closeSources ? ['map', 'room', 'dialog'] : ['map', 'room'], surfaces: { room: o.leaveRecord ? 'lorerecord' : 'lore' } }, h);
  return { submitSearch };
}
