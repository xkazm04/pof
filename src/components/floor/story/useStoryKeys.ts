'use client';

/** The map's keys, through the one keymap (`room` scope, `story` surface). */
import type { RefObject } from 'react';
import { useFloorKeys, type KeyHandlers } from '../keys';
import { moveFrom } from './nav';

export interface StoryKeyOptions {
  boardRef: RefObject<HTMLDivElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  back: () => void;
  step: (dir: 1 | -1) => void;
  /** Enter in the search field. */
  pickFirst: () => void;
}

export function useStoryKeys(o: StoryKeyOptions): void {
  const h: KeyHandlers = {
    'story.back': () => o.back(),
    'story.search': () => { o.inputRef.current?.focus(); o.inputRef.current?.select(); },
    'story.next': () => o.step(1),
    'story.prev': () => o.step(-1),
    'story.activate': () => {
      const el = document.activeElement;
      if (el === o.inputRef.current) o.pickFirst();
      else if (el instanceof HTMLElement) el.click();
    },
    'story.move': (_b, e) => {
      const box = o.boardRef.current, cur = document.activeElement;
      if (!box) return;
      const on = cur instanceof HTMLElement && box.contains(cur) && cur.hasAttribute('data-nav');
      const next = on ? moveFrom(box, cur, e.key) : box.querySelector<HTMLElement>('[aria-current]') ?? box.querySelector<HTMLElement>('[data-nav][tabindex="0"]');
      next?.focus();
      next?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    },
  };
  h['story.ends'] = h['story.move'];
  useFloorKeys({ scopes: ['map', 'room'], surfaces: { room: 'story' } }, h);
}
