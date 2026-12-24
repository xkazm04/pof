'use client';

/**
 * "Add a game", from the game switcher and from the page of a game that cannot be read: the request for the agent, or
 * a folder that is ready. Closing it leaves the page where it was.
 */
import { useEffect, useId, useRef } from 'react';
import { useFloorKeys } from '../keys';
import { useFocusBack } from '../shell/focusBack';
import { CopyRequest } from './CopyRequest';
import { FolderForm } from './FolderForm';
import s from './HomeNotice.module.css';
import d from './AddGameDialog.module.css';

export function AddGameDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (gameId: string) => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const title = useId();
  const focusBack = useFocusBack();
  useEffect(() => {
    const el = dlg.current, back = focusBack();
    if (el && !el.open) { if (typeof el.showModal === 'function') el.showModal(); else el.setAttribute('open', ''); }
    return () => { if (el?.open && typeof el.close === 'function') el.close(); back(); };
  }, [focusBack]);
  // The dialog's scope is modal: the page's keys (a digit switches games) stay quiet behind it.
  useFloorKeys({ scopes: ['dialog'] }, { 'dialog.close': onClose });
  return (
    <dialog ref={dlg} className={d.dialog} aria-labelledby={title} data-testid="add-game" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dlg.current) onClose(); }}>
      <header className={d.head}>
        <h2 id={title}>Add a game</h2>
        <button type="button" className={d.close} onClick={onClose}>Close</button>
      </header>
      <div className={`${s.page} ${d.body}`}>
        <CopyRequest />
        <FolderForm onDone={onAdded} />
      </div>
    </dialog>
  );
}
