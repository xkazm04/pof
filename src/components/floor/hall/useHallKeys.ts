'use client';

/**
 * The Hall's keys, through the ONE keymap registry (`components/floor/keys`): the `hall` scope, and the `dialog`
 * scope with its `match` surface while the compare is open. No listener of its own. `useFloorKeys` prevents the
 * default of every bound key, so Enter / Space on a focused button are re-dispatched as that button's click.
 */
import type { RefObject } from 'react';
import { useFloorKeys, type KeyHandlers, type KeyScope } from '../keys';
import type { HallController } from './useHallController';
import type { ClipClock } from './parts';
import type { HallSession } from './useHall';
import { pickOrder } from './compare';
import { stepCompare } from './MatchCompare';

export interface HallKeyDeps {
  c: HallController;
  clips: ClipClock;
  session: HallSession;
  root: RefObject<HTMLDivElement | null>;
  search: RefObject<HTMLInputElement | null>;
  playTake: (id: string) => void;
  onExit: () => void;
  /** Only while the matter hides the list (a phone): back to the list. */
  toList?: () => void;
  /** The list hides the matter (a phone): a row opens its item. */
  listOnly?: boolean;
}

const focused = () => (document.activeElement instanceof HTMLElement ? document.activeElement : null);
const inField = (el: HTMLElement | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
const ROW = '[data-role="hall-docket-item"]';
/** A button in focus takes Enter and Space as its click. The row of the open item does not: its click would only open it again. */
const pressable = (el: HTMLElement | null, listOnly: boolean) => el?.tagName === 'BUTTON' && (listOnly || !el.matches(`${ROW}[aria-current="true"]`));
const focusQuestion = (root: HTMLElement | null) => root?.querySelector<HTMLElement>('#hall-question')?.focus({ preventScroll: true });

export function useHallKeys({ c, clips, session, root, search, playTake, onExit, toList, listOnly = false }: HallKeyDeps): void {
  const own: KeyScope[] = c.dialog ? ['map', 'hall', 'dialog'] : ['map', 'hall'];
  // A modal the shell opens over the Hall (Find) owns the keys: read at press time, the Hall then binds nothing.
  const ctx = {
    get scopes(): KeyScope[] {
      const foreign = [...document.querySelectorAll('dialog[open]')].some((d) => !root.current?.contains(d));
      return foreign ? [...own, 'find'] : own;
    },
    surfaces: c.dialog?.kind === 'match' ? { dialog: 'match' as const } : undefined,
  };
  const choose = (n: number) => {
    const e = c.active;
    if (!e || !c.q) return;
    const id = pickOrder(e, c.q)[n - 1];
    if (!id) return;
    if (e.kind === 'voice') playTake(id); else c.pick(id);
    focusQuestion(root.current);
  };
  const step = (n: number) => {
    const el = focused(), inRow = !!el?.closest(ROW), onControl = el?.tagName === 'BUTTON' || el?.tagName === 'SUMMARY';
    c.step(n);
    if (inRow) requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`${ROW}[aria-current="true"]`)?.focus());
    // A filter or section pressed before keeps the focus, and Enter would press it again instead of answering the item.
    else if (onControl) requestAnimationFrame(() => focusQuestion(root.current));
  };
  const handlers: KeyHandlers = {
    'hall.back': () => {
      const el = focused();
      if (el && el === search.current && search.current.value) { c.patchView({ search: '', id: '' }); return; }
      if (inField(el)) { el?.blur(); focusQuestion(root.current); return; }
      (toList ?? onExit)();
    },
    'hall.search': () => {
      const go = () => { search.current?.focus(); search.current?.select(); };
      if (toList) { toList(); requestAnimationFrame(go); } else go();
    },
    'hall.next': () => step(1),
    'hall.prev': () => step(-1),
    // The reply bar's field; a matter's own field only where the bar has none (a voice's note is not "the note").
    'hall.note': () => (root.current?.querySelector<HTMLTextAreaElement>('[data-role="hall-reply-bar"] textarea') ?? root.current?.querySelector<HTMLTextAreaElement>('main textarea'))?.focus(),
    'hall.confirm': (_b, ev) => {
      // One press, one write: a held Enter would go on to confirm the next item before it was read.
      if (ev.repeat) return;
      const el = focused();
      // Enter on a focused control is that control's click, except on the option already chosen (Enter confirms it).
      if (el && pressable(el, listOnly) && !(el.dataset.pick !== undefined && el.getAttribute('aria-pressed') === 'true')) { el.click(); return; }
      if (el?.tagName === 'SUMMARY') { el.click(); return; }
      // The next item comes by itself: the row this one was opened from must not take the Enter meant for that.
      if (el?.matches(ROW)) focusQuestion(root.current);
      void c.confirm();
    },
    'hall.undo': () => session.flash('A recorded answer cannot be undone. Open it and press Answer again to change it.'),
    'hall.keep': () => c.mark('keep', focused()?.closest<HTMLElement>('[data-option]')?.dataset.option),
    'hall.drop': () => c.mark('drop', focused()?.closest<HTMLElement>('[data-option]')?.dataset.option),
    'hall.finish': () => c.finish(),
    'hall.pickVoice': () => {
      if (c.active?.kind !== 'voice') return;
      if (c.listening) { c.pick(c.listening); focusQuestion(root.current); } else session.flash('Play a candidate to select a voice.');
    },
    'hall.record': () => c.active && c.setDialog({ kind: 'record' }),
    'hall.compare': () => { if (c.items.length > 1) { clips.toggle(false); c.openMatch(undefined, true); } },
    'hall.play': () => {
      const el = focused();
      if (el && pressable(el, listOnly)) { el.click(); return; }
      if (c.active?.kind === 'voice') { const first = c.q ? pickOrder(c.active, c.q)[0] : undefined; playTake(c.listening || first || ''); } else clips.toggle();
    },
    help: () => c.setDialog({ kind: 'keys' }),
    'dialog.close': () => c.setDialog(null),
    'match.pick': () => c.pickFromMatch(c.compare.left),
    'match.pickRight': () => { if (c.compare.pair) c.pickFromMatch(c.compare.right); },
    'match.film': () => c.setCompare(stepCompare(c.items, c.compare, 1)),
    'match.filmBack': () => c.setCompare(stepCompare(c.items, c.compare, -1)),
    'match.play': () => clips.toggle(),
  };
  for (let n = 1; n <= 9; n++) handlers[`hall.choose.${n}`] = () => choose(n);
  useFloorKeys(ctx, handlers);
}
