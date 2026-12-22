'use client';

/**
 * The Desk's one dialog shell (prototype `#viewer`, Q0 C79 / D20): a native modal dialog (focus kept inside, the page
 * behind inert), a title bar with a close button, and a scrolling body. Escape closes it through the keymap's
 * `dialog` scope (the Desk pushes that scope while a dialog is open) and through the dialog's own cancel. A click that
 * starts on the backdrop closes it too; a text selection that only ends there does not. Closing puts focus back on what opened it, or on the page when that is gone.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
  const pressedOutside = useRef(false);
  // Read while rendering the first time: an autofocus field inside takes the focus before any effect runs.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useLayoutEffect(() => {
    const d = ref.current;
    const desk = d?.closest<HTMLElement>('[data-testid="floor-l2"]');
    if (d && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
      // showModal puts the focus on the first control (Close); a dialog with a search field starts in the field.
      d.querySelector<HTMLInputElement>('input[data-first]')?.focus({ preventScroll: true });
    }
    return () => {
      if (d?.open && typeof d.close === 'function') d.close();
      const to = opener instanceof HTMLElement && opener.isConnected && opener !== document.body ? opener : desk;
      to?.focus({ preventScroll: true });
    };
  }, [opener]);
  return (
    <dialog
      ref={ref}
      className={[s.dialog, variant ? s[variant] : ''].join(' ')}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (pressedOutside.current && e.target === e.currentTarget) onClose(); }}
    >
      <header className={s.title}>
        <h2>{title}</h2>
        <button type="button" className={s.close} onClick={onClose} aria-label="Close dialog"><Icon name="close" size={18} /> Esc</button>
      </header>
      <div className={s.body}>{children}</div>
    </dialog>
  );
}
