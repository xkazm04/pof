'use client';

/**
 * A header popover (`useHeaderPopover`: outside click, Escape, focus in and out) for the Floor Plan's header. The
 * Floor Plan listens to the whole window for its own keys, so while focus is inside an open panel a plain key must
 * stay there: Enter presses the item, Up and Down walk the items, a digit does not switch the game behind the menu.
 * Ctrl or Cmd combinations still reach the page (Ctrl+K opens Find, and the menu closes).
 */
import { useCallback, type KeyboardEvent } from 'react';
import { useHeaderPopover } from './useHeaderPopover';

const ITEMS = 'button:not([disabled]), a[href]';

/** For a wrapper around popovers that manage themselves (the activity chip, More): their keys do not leak out. */
export function isolatePanelKeys(e: KeyboardEvent<HTMLElement>): void {
  if (e.ctrlKey || e.metaKey) {
    // Find opens over the page: close the panel as a press outside it would (that is the signal it listens for).
    if (e.key.toLowerCase() === 'k') document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    return;
  }
  const panel = (e.target as HTMLElement).closest<HTMLElement>('[role="dialog"]');
  if (!panel) return;
  e.stopPropagation();
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const items = [...panel.querySelectorAll<HTMLElement>(ITEMS)];
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement as HTMLElement);
  items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
}
export const PANEL_KEYS = { onKeyDown: isolatePanelKeys };

export function useMenuPopover() {
  const pop = useHeaderPopover();
  const { close, wrapperProps } = pop;
  const own = wrapperProps.onKeyDown;
  const onKeyDown = useCallback((e: KeyboardEvent<HTMLElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { close(); return; }
    own(e);
    if (e.key !== 'Escape') isolatePanelKeys(e);
  }, [close, own]);
  return { ...pop, wrapperProps: { ref: wrapperProps.ref, onKeyDown } };
}
