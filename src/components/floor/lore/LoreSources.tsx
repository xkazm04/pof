/**
 * Where the board comes from: what each state means, and every document behind it with its role and how often it is
 * quoted. Opened from the mast (all documents) or from a quote (that document first, with the exact line).
 */
import { useEffect, useRef } from 'react';
import type { Lore } from '@pof-std/contracts';
import { ORDER_COUNT, sentence } from '@/lib/floor/lore/words';
import { fileOf, type CiteIndex } from '@/lib/floor/lore/cite';
import { Icon } from './Icon';
import s from './LoreReader.module.css';

/** The document's own meanings, or the contract's when the writer left them out. */
const STATES: readonly [string, string, string][] = [
  ['done', 'Written', 'A document states it, and the board quotes it.'],
  ['partial', 'Started', 'A hint, a plan or a proposal; the note says what is still open.'],
  ['missing', 'Missing', 'A document says it is not written, or leaves its place empty.'],
  ['unknown', 'Unknown', 'No document has a place for it. Never counted as missing.'],
];

export function LoreSources({ lore, cites, at, said, open, onClose }: { lore: Lore; cites: CiteIndex; at: string | null; said?: string; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    if (!open && d.open) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }
  }, [open]);
  const file = at ? fileOf(at) : null;
  const from = file ? lore.sources.find((x) => x.file === file) : undefined;
  const order = Object.entries(lore.counts.timeline.byOrderBasis).filter(([, v]) => v).map(([k, v]) => `${v} ${ORDER_COUNT[k] ?? k}`).join(', ');
  return (
    <dialog ref={ref} className={s.sheet} aria-label="Where this comes from" onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {open && (
        <>
          <header><h2>Where this comes from</h2><button type="button" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button></header>
          <div className={s.sheetMain}>
            {(at || said) && (
              <div className={s.cited} data-role="lore-cited">
                <small>{at ? 'This quote' : 'This hole, as the agent recorded it'}</small>
                {at && <b>{(file && cites.get(file)) ?? file}</b>}
                {from && <span>{sentence(from.role)}</span>}
                {said && <q>{said}</q>}
                {at && <code>{at}</code>}
              </div>
            )}
            <p>The board measures what the documents say, not what is built. A character can be fully animated and still have no written want.</p>
            <dl className={s.states}>{STATES.map(([k, w, v]) => <div key={k}><dt>{w}</dt><dd>{v}</dd></div>)}</dl>
            {order && <p>Events stand in story order: {order}.</p>}
            <h3>{lore.sources.length} documents</h3>
            <ul className={s.files}>
              {lore.sources.map((x) => (
                <li key={x.file} aria-current={x.file === file ? 'true' : undefined}>
                  <b>{cites.get(x.file) ?? x.file}</b><span>{x.citations} {x.citations === 1 ? 'quote' : 'quotes'}</span><code>{x.file}</code>
                </li>
              ))}
            </ul>
            {!!lore.consultedNotCited?.length && (
              <>
                <h3>Read, not quoted</h3>
                <ul className={s.files}>{lore.consultedNotCited.map((x) => <li key={x.file}><b>{sentence(x.why)}</b><code>{x.file}</code></li>)}</ul>
              </>
            )}
            <p>Written {new Date(lore.asOf).toLocaleDateString(undefined, { dateStyle: 'long' })} by an agent. It does not follow the documents by itself: ask your agent to read them again after a change.</p>
          </div>
        </>
      )}
    </dialog>
  );
}
