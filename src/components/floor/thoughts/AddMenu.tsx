'use client';

/** The header's "+": send a thought, or propose an area. Both write something for the agent that works on the game. */
import { useEffect, useRef } from 'react';
import m from '../shell/Popover.module.css';
import s from './Thoughts.module.css';
import { useFloorKeys } from '../keys';
import { useFocusBack } from '../shell/focusBack';

export function AddMenu({ anchor, onClose, onThought, onPropose }: { anchor: DOMRect; onClose: () => void; onThought: () => void; onPropose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const focusBack = useFocusBack();
  useEffect(() => {
    const back = focusBack();
    first.current?.focus();
    return back;
  }, [focusBack]);
  // A press anywhere else closes it; the "+" itself toggles.
  useEffect(() => {
    const out = (e: Event) => { const t = e.target as Element; if (!box.current?.contains(t) && !t.closest?.('[data-role="app-add"]')) onClose(); };
    document.addEventListener('pointerdown', out, true);
    return () => document.removeEventListener('pointerdown', out, true);
  }, [onClose]);
  useFloorKeys({ scopes: ['dialog'] }, { 'dialog.close': onClose });
  const left = Math.max(10, Math.min(window.innerWidth - 350, anchor.right - 340));
  return (
    <div ref={box} className={m.menu} role="dialog" aria-label="Add" style={{ left, top: anchor.bottom + 8 }}>
      <button ref={first} type="button" className={s.entry} aria-label="Send a thought" onClick={onThought}>
        <b>Send a thought</b><kbd>T</kbd><small>Say what to make or change; an agent works on it.</small>
      </button>
      <button type="button" className={s.entry} aria-label="Propose an area" onClick={onPropose}>
        <b>Propose an area</b><small>Write the request for a new room on the plan.</small>
      </button>
    </div>
  );
}
