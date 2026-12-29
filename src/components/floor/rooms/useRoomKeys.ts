'use client';

/**
 * The room's keys, through the keymap registry (scope `room`, surface `punchcard`; `dialog` while a sheet is open).
 * A handler exists only while it applies (its getter answers `undefined` otherwise), so the registry never swallows a
 * key the room does not use: Enter on a focused button still clicks it, arrows still scroll. Every handler also
 * stands aside while focus is outside the room (the shell's Find dialog, the header).
 */
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFloorKeys, type KeyHandlers } from '../keys';
import type { KeyBinding } from '../keys/bindings';
import type { StripHandle } from './mast/CoverageStrip';

export interface RoomKeyActions {
  root: RefObject<HTMLElement | null>;
  strip: RefObject<StripHandle | null>;
  search: RefObject<HTMLInputElement | null>;
  sheetOpen: boolean;
  searchRecords?: boolean;
  closeSheet: () => void;
  /** Esc: the search text, if any, is cleared first. */
  query: () => string;
  clearQuery: () => void;
  back: () => void;
  prev?: () => void;
  next?: () => void;
}

type Run = (b: KeyBinding) => void;

const active = (): Element | null => (typeof document === 'undefined' ? null : document.activeElement);

export function useRoomKeys(a: RoomKeyActions): void {
  const live = useRef(a);
  useEffect(() => { live.current = a; });
  const handlers = useMemo<KeyHandlers>(() => {
    /** The shell puts the focus on the box around the room when it opens (`FloorApp`), so that box is the room too. */
    const around = (el: Element) => { const root = live.current.root.current; return root !== null && el !== root && el.contains(root); };
    const here = () => {
      const el = active();
      const root = live.current.root.current;
      return !el || el === document.body || Boolean(root?.contains(el)) || around(el);
    };
    const slider = () => live.current.strip.current?.isSlider(active()) ?? false;
    const inSearch = () => active() !== null && active() === live.current.search.current;
    const row = () => {
      const el = active();
      return el instanceof HTMLElement && el.matches('[data-pick]') && here() ? el : null;
    };
    const pick = (n: number) => live.current.root.current?.querySelector<HTMLElement>(`[data-pick="${n}"]`);
    /** The grid of pictures a focused picture stands in: the arrows then move in two directions. */
    const grid = () => row()?.closest<HTMLElement>('[data-grid]') ?? null;
    const columns = () => {
      const g = grid();
      return g ? Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').length) : 1;
    };
    /** Focus rests on nothing the reader chose: the page, the room's own container or its title. */
    const unfocused = () => {
      const el = active();
      return !el || el === document.body || around(el) || (here() && el.matches('[tabindex="-1"]:not([data-pick])'));
    };
    /** The first row in sight: the first arrow in a freshly opened (or scrolled) room goes to it. */
    const firstInSight = (): HTMLElement | null => {
      const rows = [...(live.current.root.current?.querySelectorAll<HTMLElement>('[data-pick]') ?? [])];
      const box = rows[0]?.closest('[data-role="l1-scroller"]');
      if (!box) return rows[0] ?? null;
      const top = box.getBoundingClientRect().top + (box.querySelector('[data-role="l1-table-head"]')?.getBoundingClientRect().height ?? 0) - 1;
      return rows.find((r) => r.getBoundingClientRect().top >= top) ?? rows[0];
    };
    const enterList = (): Run | undefined => (unfocused() && firstInSight() ? () => firstInSight()?.focus() : undefined);
    const moveRow = (step: number): Run => () => {
      const el = row();
      if (el) pick(Number(el.dataset.pick) + step)?.focus();
    };
    /** Home and End: the list's ends come into view first (only the rows in view are mounted). */
    const toEnd = (end: boolean): Run => () => {
      const box = row()?.closest<HTMLElement>('[data-role="l1-scroller"]');
      if (!box) return;
      const at = end ? Number(box.dataset.count) - 1 : 0;
      box.scrollTop = end ? box.scrollHeight : 0;
      // The end mounts a render after the scroll; give up quietly if the list changed meanwhile.
      let tries = 12;
      const land = () => {
        const el = pick(at);
        if (el) el.focus({ preventScroll: true });
        else if (tries-- > 0) requestAnimationFrame(land);
      };
      requestAnimationFrame(land);
    };
    /** The rail's rooms are one tab stop: the arrows move among them. */
    const inRail = () => { const el = active(); return el instanceof HTMLElement && el.matches('[data-rail]') ? el : null; };
    const moveRail = (step: 1 | -1): Run => () => {
      const all = [...(live.current.root.current?.querySelectorAll<HTMLElement>('[data-rail]') ?? [])];
      const at = all.findIndex((x) => x === inRail());
      if (at >= 0) all[at + step]?.focus();
    };
    /** An act's beats and quests, likewise. */
    const inMarks = () => { const el = active(); return el instanceof HTMLElement && el.matches('[data-mark]') && here() ? el : null; };
    const moveMark = (step: 1 | -1): Run => () => {
      const all = [...(inMarks()?.closest('[data-marks]')?.querySelectorAll<HTMLElement>('[data-mark]') ?? [])];
      const at = all.findIndex((x) => x === inMarks());
      if (at >= 0) all[at + step]?.focus();
    };
    const when = (ok: () => boolean, run: Run): Run | undefined => (ok() ? run : undefined);
    return {
      get 'room.back'() {
        return when(here, () => { if (live.current.query()) live.current.clearQuery(); else live.current.back(); });
      },
      get 'room.prev'() { return live.current.prev && here() ? () => live.current.prev?.() : undefined; },
      get 'room.next'() { return live.current.next && here() ? () => live.current.next?.() : undefined; },
      get 'room.search'() {
        return when(() => here() && live.current.search.current !== null, () => { live.current.search.current?.focus(); live.current.search.current?.select(); });
      },
      get 'room.up'() { return slider() ? () => live.current.strip.current?.step(1) : inRail() ? moveRail(-1) : row() ? moveRow(-columns()) : enterList(); },
      get 'room.down'() { return slider() ? () => live.current.strip.current?.step(-1) : inRail() ? moveRail(1) : row() ? moveRow(columns()) : enterList(); },
      get 'room.stripNext'() { return slider() ? () => live.current.strip.current?.step(1) : grid() ? moveRow(1) : inMarks() ? moveMark(1) : undefined; },
      get 'room.stripPrev'() { return slider() ? () => live.current.strip.current?.step(-1) : grid() ? moveRow(-1) : inMarks() ? moveMark(-1) : undefined; },
      get 'room.stripStart'() { return slider() ? () => live.current.strip.current?.ends('start') : row() ? toEnd(false) : undefined; },
      get 'room.stripEnd'() { return slider() ? () => live.current.strip.current?.ends('end') : row() ? toEnd(true) : undefined; },
      get 'room.open'() {
        if (slider()) return () => live.current.strip.current?.locate();
        if (inSearch()) return () => live.current.root.current?.querySelector<HTMLElement>('[data-pick], [data-role="l1-dense-ledger-row"]')?.click();
        return undefined;
      },
      get 'dialog.close'() { return live.current.sheetOpen ? () => live.current.closeSheet() : undefined; },
    };
  }, []);
  useFloorKeys({ scopes: a.sheetOpen ? ['map', 'room', 'dialog'] : ['map', 'room'], surfaces: { room: a.searchRecords ? 'record-collection' : 'punchcard' } }, handlers);
}
