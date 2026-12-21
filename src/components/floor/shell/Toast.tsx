'use client';

/** One short message at a time, in its own state: a message re-renders this line, never the plan or an open room. */
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import b from './Boot.module.css';
import { UI_TIMEOUTS } from '@/lib/constants';

export interface ToastHandle { say: (text: string) => void }

export function Toast({ handle }: { handle: Ref<ToastHandle> }) {
  const [msg, setMsg] = useState({ text: '', on: false });
  const timer = useRef<number | null>(null);
  useImperativeHandle(handle, () => ({
    say: (text) => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      setMsg({ text, on: true });
      timer.current = window.setTimeout(() => setMsg((m) => ({ ...m, on: false })), UI_TIMEOUTS.toast);
    },
  }), []);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  return <div className={b.toast} data-on={msg.on || undefined} role="status" aria-live="polite">{msg.text}</div>;
}
