'use client';

/** One short message at a time, in its own state: a message re-renders this line, never the plan or an open room. */
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import b from './Boot.module.css';
import { UI_TIMEOUTS } from '@/lib/constants';

export interface ToastHandle { say: (text: string) => void }

const SAY = 'pof:floor-say';
/** For a part that has no way to the page's handle (a boundary): says a line on the page. */
export const sayOnPage = (text: string): void => { window.dispatchEvent(new CustomEvent(SAY, { detail: text })); };

export function Toast({ handle }: { handle: Ref<ToastHandle> }) {
  const [msg, setMsg] = useState({ text: '', on: false });
  const timer = useRef<number | null>(null);
  const say = useCallback((text: string) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    setMsg({ text, on: true });
    timer.current = window.setTimeout(() => setMsg((m) => ({ ...m, on: false })), UI_TIMEOUTS.toast);
  }, []);
  useImperativeHandle(handle, () => ({ say }), [say]);
  useEffect(() => {
    const hear = (e: Event) => say((e as CustomEvent<string>).detail);
    window.addEventListener(SAY, hear);
    return () => window.removeEventListener(SAY, hear);
  }, [say]);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  return <div className={b.toast} data-on={msg.on || undefined} role="status" aria-live="polite">{msg.text}</div>;
}
