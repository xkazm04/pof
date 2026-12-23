'use client';
// The window stack (prototype core.js `openLayer`, `paintLayer`, `back`, `closeLayer`): one <dialog>, a
// stack of scenes in it, Back pops a scene, the last Back closes. A window opened from a picture lifts that
// picture into the window and sets it back down when it closes. Browser Back closes the window first
// (runtime/layerHistory).
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { closeEntry, openEntry } from '../runtime/layerHistory';
import { slideIn } from '../runtime/motion';
import { canTurn, clearNames, pageTurn } from '../runtime/pageTurn';
import { LAYER_TITLES, type LayerKey, type Scene } from './types';

/** The picture a window lifts from: an image in the pressed control, or the stage B poster's key art. */
function liftSource(origin: Element | null | undefined): HTMLElement | null {
  if (!origin) return null;
  const img = origin.querySelector('img');
  if (img) return img;
  return origin.closest('.poster,.key-field')?.querySelector<HTMLElement>('.key-field:not(.ghost)>img,:scope>img') ?? null;
}

export interface LayerStack {
  readonly stack: readonly Scene[];
  readonly dialog: RefObject<HTMLDialogElement | null>;
  open(key: LayerKey, arg: string, origin?: Element | null): void;
  back(): void;
  /** Close the whole window (through history). `settle` sets a lifted picture back down. */
  close(settle?: boolean): void;
  /** Replace the top scene's argument (the studio visit's frame). */
  retarget(arg: string): void;
}

export function useLayerStack(): LayerStack {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stack, setStack] = useState<readonly Scene[]>([]);
  const stackRef = useRef<readonly Scene[]>([]);
  const entry = useRef<number | null>(null);
  const previousFocus = useRef<Element | null>(null);
  const liftFrom = useRef<HTMLElement | null>(null);
  const settleOnClose = useRef(false);
  const revisit = useRef(false);
  /** The studio visit's picker held the focus when its frame changed (the scene is drawn anew): it keeps it. */
  const picking = useRef(false);

  const commit = useCallback((next: readonly Scene[]) => {
    stackRef.current = next;
    setStack(next);
  }, []);

  // Paint: show the window, restore the scene's scroll, focus Back, slide the body in.
  useLayoutEffect(() => {
    const d = dialog.current;
    const current = stack.at(-1);
    if (!d || !current) return;
    d.dataset.view = current.key;
    d.setAttribute('aria-label', LAYER_TITLES[current.key]);
    if (!d.open) d.showModal();
    d.scrollTop = current.y ?? 0;
    const picked = picking.current ? d.querySelector<HTMLElement>('.dev-select .chosen') : null;
    picking.current = false;
    (picked ?? d.querySelector<HTMLElement>('.go-back'))?.focus({ preventScroll: true });
    slideIn(d.querySelector('.layer-body'), revisit.current);
    revisit.current = false;
  }, [stack]);

  const shut = useCallback(() => {
    entry.current = null;
    const settle = settleOnClose.current;
    settleOnClose.current = false;
    const home = liftFrom.current;
    liftFrom.current = null;
    const d = dialog.current;
    const picture = settle && stackRef.current.length === 1 ? d?.querySelector<HTMLElement>('.layer-body img') : null;
    const finish = () => {
      commit([]);
      if (d?.open) d.close();
      if (d) delete d.dataset.view;
      const f = previousFocus.current;
      if (f instanceof HTMLElement && f.isConnected) f.focus({ preventScroll: true });
    };
    if (!picture || !home?.isConnected || !canTurn()) {
      finish();
      return;
    }
    clearNames();
    picture.style.viewTransitionName = 'lift';
    pageTurn(
      () => {
        flushSync(finish);
        home.style.viewTransitionName = 'lift';
      },
      { kind: 'lift' },
    );
  }, [commit]);

  const close = useCallback(
    (settle = false) => {
      settleOnClose.current = settle;
      if (entry.current !== null) closeEntry(entry.current);
      else shut();
    },
    [shut],
  );

  const back = useCallback(() => {
    const s = stackRef.current;
    if (s.length <= 1) {
      close(true);
      return;
    }
    revisit.current = true;
    commit(s.slice(0, -1));
  }, [close, commit]);

  const open = useCallback(
    (key: LayerKey, arg: string, origin?: Element | null) => {
      const s = stackRef.current;
      const opening = s.length === 0;
      const d = dialog.current;
      if (!d) return;
      if (opening) previousFocus.current = document.activeElement;
      const below = s.at(-2);
      if (below && below.key === key && below.arg === arg) {
        back();
        return;
      }
      const kept = opening ? [] : [...s.slice(0, -1), { ...s.at(-1)!, y: d.scrollTop }];
      const next = [...kept, { key, arg }];
      if (opening) entry.current = openEntry(shut);
      const picture = opening && (key === 'game' || key === 'zoom') && canTurn() ? liftSource(origin) : null;
      liftFrom.current = picture;
      if (!picture) {
        commit(next);
        return;
      }
      clearNames();
      picture.style.viewTransitionName = 'lift';
      pageTurn(
        () => {
          picture.style.removeProperty('view-transition-name');
          flushSync(() => commit(next));
          const landed = d.querySelector<HTMLElement>('.layer-body img');
          if (landed) landed.style.viewTransitionName = 'lift';
        },
        { origin, kind: 'lift' },
      );
    },
    [back, commit, shut],
  );

  const retarget = useCallback(
    (arg: string) => {
      const s = stackRef.current;
      const top = s.at(-1);
      picking.current = !!document.activeElement?.closest('.dev-select');
      if (top) commit([...s.slice(0, -1), { ...top, arg }]);
    },
    [commit],
  );

  return { stack, dialog, open, back, close, retarget };
}
