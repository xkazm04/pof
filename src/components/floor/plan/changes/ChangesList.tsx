'use client';

/**
 * The plan's one quiet line about what changed since the owner last looked, and the list it opens: by room, the worst
 * first, each line from what to what, each room a way into it. With nothing changed there is no line. The list is a
 * window over the plan, so opening it moves nothing. The window also holds what agents wrote (`written.tsx`), closed.
 */
import { useEffect, useRef, useState } from 'react';
import c from './Changes.module.css';
import { useFloorKeys } from '../../keys';
import { useFocusBack } from '../../shell/focusBack';
import type { Seen } from '../seen';
import { headline, type RoomChange, type Tone } from './compare';
import { WrittenByAgents, useWritten, type Written } from './written';

const MARK: Readonly<Record<Tone, { glyph: string; word: string }>> = { worse: { glyph: '!', word: 'Worse' }, better: { glyph: '\u2191', word: 'Better' }, new: { glyph: '+', word: 'New' } };
const KEPT = 'These notes are kept in this browser only; another browser starts over.';

function Lines({ x }: { x: RoomChange }) {
  return (
    <>
      <b>{x.label}</b>
      {x.lines.map((l, i) => (
        <span key={i} className={c.line} data-tone={l.tone}>
          <i aria-hidden="true">{MARK[l.tone].glyph}</i><span className={c.sr}>{MARK[l.tone].word}: </span>{l.text}
        </span>
      ))}
    </>
  );
}

function ChangesDialog({ title, list, written, onOpen, onMarkAll, onClose }: { title: string; list: readonly RoomChange[]; written: Written; onOpen: (id: string) => void; onMarkAll: () => void; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const focusBack = useFocusBack();
  useEffect(() => {
    const d = dlg.current, back = focusBack();
    if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    return () => { if (d?.open && typeof d.close === 'function') d.close(); back(); };
  }, [focusBack]);
  useFloorKeys({ scopes: ['map', 'dialog'] }, { 'dialog.close': onClose });
  return (
    <dialog ref={dlg} className={c.dialog} aria-labelledby="floor-changes-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dlg.current) onClose(); }}>
      <header className={c.head}>
        <h2 id="floor-changes-title">{title}</h2>
        <button type="button" className={c.quiet} onClick={onClose}>Close</button>
      </header>
      <div className={c.scroll}>
        {list.length > 0 && (
          <ul className={c.list}>
            {list.map((x) => (
              <li key={x.id}>
                {x.gone ? <span className={c.room}><Lines x={x} /></span> : <button type="button" className={c.room} onClick={() => onOpen(x.id)}><Lines x={x} /></button>}
              </li>
            ))}
          </ul>
        )}
        {written && <WrittenByAgents written={written} />}
      </div>
      <footer className={c.foot}>
        <p>{list.length > 0 && 'Open a room to mark it as seen. '}{KEPT}</p>
        {list.length > 0 && <button type="button" className={c.solid} onClick={onMarkAll}>Mark all as seen</button>}
      </footer>
    </dialog>
  );
}

export function ChangesList({ seen, game, written, onOpen }: { seen: Seen; game?: string; written?: Written; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const { list, undo, notice, dismiss } = seen;
  const agents = useWritten(game, written);
  const { fresh, seen: readAgents } = agents;
  // Having the window open is having the agents' lines in front of you.
  useEffect(() => { if (open) readAgents(); }, [open, readAgents]);
  // Nothing left to list closes the window for good: a later change does not open it by itself.
  if (open && !list.length && !written) setOpen(false);
  if (!list.length && !undo && !notice && !fresh && !open) return null;
  const title = list.length ? headline(list, seen.since) : 'Written by agents';
  return (
    <div className={c.bar} data-role="l0-changes">
      {notice && <p className={c.pill}>Poof now counts differently, so what is done or missing was read afresh.<button type="button" className={c.quiet} onClick={dismiss}>OK</button></p>}
      {(list.length > 0 || fresh) && <button type="button" className={c.pill} aria-haspopup="dialog" onClick={() => setOpen(true)}>{list.length ? title : 'New lines written by agents'}</button>}
      {!list.length && undo && <p className={c.pill} role="status">All marked as seen.<button type="button" className={c.quiet} onClick={undo}>Undo</button></p>}
      {open && (
        <ChangesDialog title={title} list={list} written={written} onClose={() => setOpen(false)} onMarkAll={() => { setOpen(false); seen.markAll(); }} onOpen={(id) => { setOpen(false); onOpen(id); }} />
      )}
    </div>
  );
}
