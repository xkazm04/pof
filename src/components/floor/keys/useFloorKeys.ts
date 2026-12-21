'use client';

/**
 * The Floor Plan's one keyboard listener: resolves each press through the registry for the active scopes and calls
 * the handler bound to its action. A surface registers handlers, never a `keydown` listener of its own (gate:
 * `src/__tests__/lib/floor/gates.test.ts`).
 *
 * Several surfaces register at once (the shell, the room, an open sheet). The one mounted last is asked first, so a
 * surface answers before the shell behind it; and while any of them holds a modal scope (`find`, `dialog`), only
 * those that hold it are asked, so Escape on an open sheet never also leaves the room. A key a part of the page binds
 * for itself (its `surface`) comes before the page's own, whichever mounted first: Escape clears a diagram's selection
 * before it leaves the record.
 */
import { useEffect, useRef } from 'react';
import { resolveKey, type KeyContext } from './registry';
import { FLOOR_BINDINGS, KEY_SCOPES, MODAL_SCOPES, type KeyBinding, type KeyScope } from './bindings';

/** A handler gets the binding and the press itself (its target, its repeat); most need neither. The press is already prevented. */
export type KeyHandlers = Partial<Record<string, (binding: KeyBinding, event: KeyboardEvent) => void>>;
interface Listener { ctx: Omit<KeyContext, 'inInput'>; handlers: KeyHandlers }

const NOT_TYPED = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file']);
const STEPS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

function inTextField(t: EventTarget | null): boolean {
  if (t instanceof HTMLInputElement) return !NOT_TYPED.has(t.type);
  return t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
}
/** A native slider or radio group steps itself. */
const stepsItself = (t: EventTarget | null, key: string): boolean => t instanceof HTMLInputElement && (t.type === 'range' || t.type === 'radio') && STEPS.has(key);
/** A control that has its own use for Enter (and, a list, for the arrows). */
const ownsKey = (t: EventTarget | null): boolean => t instanceof HTMLElement && t.closest('button, a[href], select, summary') !== null;

const live = new Set<{ current: Listener }>();
const topOf = (l: Listener): KeyScope | undefined => l.ctx.scopes[l.ctx.scopes.length - 1];

function onKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.isComposing || stepsItself(e.target, e.key)) return;
  const all = [...live].reverse().map((r) => r.current);
  const modal = [...MODAL_SCOPES].find((m) => all.some((l) => topOf(l) === m));
  const inInput = inTextField(e.target);
  const asked = all.filter((l) => !modal || topOf(l) === modal).flatMap((l) => {
    const b = resolveKey(e, { scopes: l.ctx.scopes, surfaces: l.ctx.surfaces, inInput });
    return b && !(b.yields && ownsKey(e.target)) ? [{ b, l }] : [];
  });
  for (const { b, l } of [...asked.filter((x) => x.b.surface), ...asked.filter((x) => !x.b.surface)]) {
    const run = l.handlers[b.action];
    if (!run) continue;
    e.preventDefault();
    run(b, e);
    return;
  }
}

/** Focus is on this part of the page, inside it, or on nothing in particular (the page or a layer around it). */
export function focusNear(part: Element | null): boolean {
  const el = document.activeElement;
  return part !== null && (!el || el.contains(part) || part.contains(el));
}

export interface LiveKeys extends Pick<KeyContext, 'scopes' | 'surfaces'> { has: (action: string) => boolean }

/** What the keyboard does on the page behind the shortcuts dialog: the innermost view and the actions wired there. */
export function liveKeys(): LiveKeys {
  const all = [...live].map((r) => r.current).filter((l) => { const t = topOf(l); return t !== undefined && !MODAL_SCOPES.includes(t); });
  const deep = all.reduce<Listener | undefined>((a, l) => (!a || KEY_SCOPES.indexOf(topOf(l) ?? 'map') > KEY_SCOPES.indexOf(topOf(a) ?? 'map') ? l : a), undefined);
  // The shell names a surface from the address; the part that answers that surface's keys knows better and comes last.
  const answers = (l: Listener) => FLOOR_BINDINGS.some((b) => b.surface && b.scope !== 'global' && l.ctx.surfaces?.[b.scope] === b.surface && b.action in l.handlers);
  const named = [...all.filter((l) => !answers(l)), ...all.filter(answers)];
  return { scopes: deep?.ctx.scopes ?? ['map'], surfaces: Object.assign({}, ...named.map((l) => l.ctx.surfaces ?? {})), has: (action) => all.some((l) => action in l.handlers) };
}

export function useFloorKeys(ctx: Omit<KeyContext, 'inInput'>, handlers: KeyHandlers): void {
  const mine = useRef<Listener>({ ctx, handlers });
  useEffect(() => {
    mine.current = { ctx, handlers };
  });
  useEffect(() => {
    if (!live.size) window.addEventListener('keydown', onKey);
    live.add(mine);
    return () => {
      live.delete(mine);
      if (!live.size) window.removeEventListener('keydown', onKey);
    };
  }, []);
}
