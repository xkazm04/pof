'use client';

/**
 * The Floor Plan's one keyboard listener: resolves each press through the registry for the active scopes and calls
 * the handler bound to its action. A surface registers handlers, never a `keydown` listener of its own (gate:
 * `src/__tests__/lib/floor/gates.test.ts`).
 */
import { useEffect, useRef } from 'react';
import { resolveKey, type KeyContext } from './registry';
import type { KeyBinding } from './bindings';

export type KeyHandlers = Partial<Record<string, (binding: KeyBinding) => void>>;

function inTextField(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
}

export function useFloorKeys(ctx: Omit<KeyContext, 'inInput'>, handlers: KeyHandlers): void {
  const live = useRef({ ctx, handlers });
  useEffect(() => {
    live.current = { ctx, handlers };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const { ctx: c, handlers: h } = live.current;
      const b = resolveKey(e, { ...c, inInput: inTextField(e.target) });
      const run = b ? h[b.action] : undefined;
      if (!b || !run) return;
      e.preventDefault();
      run(b);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
