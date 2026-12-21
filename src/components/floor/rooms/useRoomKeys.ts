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
    const here = () => {
      const el = active();
      const root = live.current.root.current;
      return !el || el === document.body || Boolean(root?.contains(el));
    };
    const slider = () => live.current.strip.current?.isSlider(active()) ?? false;
    const inSearch = () => active() !== null && active() === live.current.search.current;
    const row = () => {
      const el = active();
      return el instanceof HTMLElement && el.matches('[data-pick]') && here() ? el : null;
    };
    const moveRow = (step: 1 | -1): Run => () => {
      const el = row();
      if (!el) return;
      live.current.root.current?.querySelector<HTMLElement>(`[data-pick="${Number(el.dataset.pick) + step}"]`)?.focus();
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
      get 'room.up'() { return slider() ? () => live.current.strip.current?.step(1) : row() ? moveRow(-1) : undefined; },
      get 'room.down'() { return slider() ? () => live.current.strip.current?.step(-1) : row() ? moveRow(1) : undefined; },
      get 'room.stripNext'() { return when(slider, () => live.current.strip.current?.step(1)); },
      get 'room.stripPrev'() { return when(slider, () => live.current.strip.current?.step(-1)); },
      get 'room.stripStart'() { return when(slider, () => live.current.strip.current?.ends('start')); },
      get 'room.stripEnd'() { return when(slider, () => live.current.strip.current?.ends('end')); },
      get 'room.open'() {
        if (slider()) return () => live.current.strip.current?.locate();
        if (inSearch()) return () => live.current.root.current?.querySelector<HTMLElement>('[data-pick], [data-role="l1-dense-ledger-row"]')?.click();
        return undefined;
      },
      get 'dialog.close'() { return live.current.sheetOpen ? () => live.current.closeSheet() : undefined; },
    };
  }, []);
  useFloorKeys({ scopes: a.sheetOpen ? ['map', 'room', 'dialog'] : ['map', 'room'], surfaces: { room: 'punchcard' } }, handlers);
}
