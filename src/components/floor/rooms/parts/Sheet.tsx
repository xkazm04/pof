'use client';

/**
 * The room's sheet: one modal dialog for Sources, a column's coverage filter and the Filters form (the prototype's
 * `catalog.js` `sheet`; Q0 D20). Esc is the keymap's `dialog.close` (the room passes the dialog scope while it is
 * open); a click on the backdrop closes it too.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import s from './sheet.module.css';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof el.showModal === 'function' && !el.open) el.showModal();
    else el.setAttribute('open', '');
    return () => { if (el.open && typeof el.close === 'function') el.close(); };
  }, []);
  return (
    <dialog
      ref={ref}
      className={s.sheet}
      aria-label={title}
      data-room-sheet=""
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) onClose();
      }}
    >
      <header className={s.head}>
        <h2>{title}</h2>
        <button type="button" className={s.close} aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button>
      </header>
      <div className={s.main}>{children}</div>
    </dialog>
  );
}
