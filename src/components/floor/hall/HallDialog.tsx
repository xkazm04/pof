'use client';

/**
 * The Hall's dialog shell (prototype `#hallbox` `modal` / `close`): a native modal `<dialog>` (top layer, inert page
 * behind, its own backdrop), focus returned to the trigger on close. Escape reaches it through the keymap's `dialog`
 * scope; the native cancel is turned into the same close so both paths agree. `fold` and `entry` are its parts.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import css from './Dialog.module.css';
import ui from './ui.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

export interface HallDialogProps {
  title: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
  bodyClass?: string;
  testId?: string;
}

export function HallDialog({ title, wide, onClose, children, bodyClass = '', testId }: HallDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (el && !el.open) {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    }
    return () => {
      if (el?.open && typeof el.close === 'function') el.close();
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} className={`${css.box} ${wide ? css.wide : ''}`} aria-labelledby={id} data-testid={testId}
      onCancel={(ev) => { ev.preventDefault(); onClose(); }}
      onClick={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}>
      <div className={css.head}>
        <h2 id={id}>{title}</h2>
        <span className={ui.spacer} />
        <Tooltip content="Close (Esc)"><button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Close (Esc)" onClick={onClose}><Icon name="close" size={19} /></button></Tooltip>
      </div>
      <div className={`${css.body} ${ui.scroll} ${bodyClass}`}>{children}</div>
    </dialog>
  );
}

export function Fold({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className={css.fold} open={open}>
      <summary>{title}<Icon name="more" /></summary>
      <div>{children}</div>
    </details>
  );
}

export function DialogEntry({ title, meta, children }: { title: string; meta?: string; children?: ReactNode }) {
  return (
    <div className={css.entry}>
      <div className={ui.between}><b>{title}</b><small>{meta}</small></div>
      {children}
    </div>
  );
}
