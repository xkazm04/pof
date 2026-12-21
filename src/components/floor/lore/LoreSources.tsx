/** "How it is measured": the lore document's state words, order bases and every cited source file, in a sheet. */
import { useEffect, useRef } from 'react';
import type { Lore } from '@pof-std/contracts';
import { ORDER_BASIS } from './words';
import { Icon } from './Icon';
import s from './LoreReader.module.css';

export function LoreSources({ lore, open, onClose }: { lore: Lore; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    if (!open && d.open) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }
  }, [open]);
  const fact = (k: string, b: string, v: string, n?: number) => (
    <div key={k} className={s.fact}><b>{b}</b>{n != null && <strong>{n}</strong>}<span>{v}</span></div>
  );
  return (
    <dialog ref={ref} className={s.sheet} aria-label="Codex / lore · how it is measured" onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {open && (
        <>
          <header><h2>Codex / lore · how it is measured</h2><button type="button" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button></header>
          <div className={s.sheetMain}>
            <p>This page measures what the documents say, not what is built. A character can be fully animated and have no written want. Every written or started facet cites a file and line; the quote is verbatim.</p>
            <h3>Facet states</h3>
            {Object.entries(lore.states ?? {}).map(([k, v]) => fact(k, k, v))}
            <h3>Story events</h3>
            {Object.entries(lore.timelineStates ?? {}).map(([k, v]) => fact(k, k, v))}
            <p>Order: {Object.entries(lore.counts.timeline.byOrderBasis).map(([k, v]) => `${v} ${ORDER_BASIS[k] ?? k}`).join(' · ')}. No date is invented.</p>
            <h3>Sources · {lore.sources.length} files</h3>
            {lore.sources.map((x) => fact(x.file, x.file, x.role, x.citations))}
            {!!lore.consultedNotCited?.length && <><h3>Read, not cited</h3>{lore.consultedNotCited.map((x) => fact(x.file, x.file, x.why))}</>}
            <p>Staged {lore.asOf}.{lore.sourceRoots?.status ? ` Status snapshot: ${lore.sourceRoots.status}` : ''}</p>
          </div>
        </>
      )}
    </dialog>
  );
}
