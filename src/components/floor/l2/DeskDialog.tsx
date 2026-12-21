'use client';

/**
 * The Desk's one dialog shell (prototype `#viewer`, Q0 C79 / D20): a native modal dialog (focus kept inside, the page
 * behind inert), a title bar with a close button, and a scrolling body. Escape closes it through the keymap's
 * `dialog` scope (the Desk pushes that scope while a dialog is open) and through the dialog's own cancel.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../media/Icon';
import s from './DeskDialog.module.css';

export interface DeskDialogProps {
  title: string;
  /** `loupe` large media; `browse` a search list. */
  variant?: 'loupe' | 'browse';
  onClose: () => void;
  children: ReactNode;
}

export default function DeskDialog({ title, variant, onClose, children }: DeskDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    return () => { if (d?.open && typeof d.close === 'function') d.close(); };
  }, []);
  return (
    <dialog
      ref={ref}
      className={[s.dialog, variant ? s[variant] : ''].join(' ')}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
    >
      <header className={s.title}>
        <h2>{title}</h2>
        <button type="button" className={s.close} onClick={onClose} aria-label="Close dialog"><Icon name="close" size={18} /> Esc</button>
      </header>
      <div className={s.body}>{children}</div>
    </dialog>
  );
}
