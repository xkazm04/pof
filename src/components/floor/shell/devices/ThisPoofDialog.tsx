'use client';

/** "This Poof": what concerns the installation and no single game, one section each. */
import { useEffect, useRef, type ComponentType } from 'react';
import k from '../../keys/Keys.module.css';
import { useFloorKeys } from '../../keys';
import { CopiesSection } from '../copies/CopiesSection';
import { useFocusBack } from '../focusBack';
import { DevicesSection } from './DevicesSection';
import s from './Devices.module.css';

/** A new section is one entry here. */
const SECTIONS: readonly ComponentType<{ gameId: string }>[] = [DevicesSection, CopiesSection];

export function ThisPoofDialog({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const focusBack = useFocusBack();
  useEffect(() => {
    const d = dlg.current, back = focusBack();
    if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    return () => { if (d?.open && typeof d.close === 'function') d.close(); back(); };
  }, [focusBack]);
  useFloorKeys({ scopes: ['dialog'] }, { 'dialog.close': onClose });
  return (
    <dialog ref={dlg} className={k.dialog} data-single="" aria-labelledby="this-poof-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dlg.current) onClose(); }}>
      <header className={k.head}>
        <h2 id="this-poof-title">This Poof</h2>
        <button type="button" className={k.close} aria-label="Close" onClick={onClose}><kbd className={k.kbd}>Esc</kbd></button>
      </header>
      <div className={s.sections}>
        {SECTIONS.map((Section, i) => <Section key={i} gameId={gameId} />)}
      </div>
    </dialog>
  );
}
