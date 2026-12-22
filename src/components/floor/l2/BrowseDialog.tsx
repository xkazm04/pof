'use client';

/**
 * Browse records (prototype `detail.js` `browse`, Q0 C79 / D21): every record of the game the directory knows, found
 * by name, key, type or room, narrowed by type. Up / Down (and Page Up / Down) move, Enter opens: the Desk pushes the
 * keymap's `find` scope while this is open and passes the actions through `useFloorKeys` here. The picture of the
 * selected record shows large beside the list when the records on show have pictures.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFloorKeys } from '../keys';
import { Icon } from '../media/Icon';
import type { Directory, DirEntry } from './directory';
import DeskDialog from './DeskDialog';
import { KIND_LABEL } from './labels';
import { Face } from './parts';
import s from './BrowseDialog.module.css';

const norm = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const idOf = (e: DirEntry) => `${e.kind}:${e.key}`;
const PAGE = 8;

function Picture({ e, className }: { e: DirEntry; className: string }) {
  return e.image ? <Face className={className} src={e.image} /> : <span className={className}><Icon name={e.kind === 'questmap' ? 'book' : 'file'} /></span>;
}

export default function BrowseDialog({ dir, kind, current, onClose, onPick, onRetry }: {
  dir: Directory | null; kind: string; /** The open record's key: selected when the list opens. */ current?: string; onClose: () => void; onPick: (e: DirEntry) => void; /** Reads the list again after it failed. */ onRetry: () => void;
}) {
  const [q, setQ] = useState('');
  const [type, setType] = useState(kind);
  const [picked, setPicked] = useState<string | null>(current ? `${kind}:${current}` : null);
  const list = useRef<HTMLDivElement>(null);
  const pool = useMemo(() => {
    const seen = new Set<string>();
    return (dir?.entries ?? []).filter((e) => { const k = idOf(e); if (seen.has(k)) return false; seen.add(k); return true; })
      .map((e) => ({ e, hay: norm(`${e.name} ${e.key} ${KIND_LABEL[e.kind] ?? e.kind} ${dir?.rooms[e.room] ?? e.room}`) }));
  }, [dir]);
  const kinds = useMemo(() => {
    const n = new Map<string, number>();
    for (const x of pool) n.set(x.e.kind, (n.get(x.e.kind) ?? 0) + 1);
    return [...n];
  }, [pool]);
  const words = norm(q).split(' ').filter(Boolean);
  const only = kinds.some(([k]) => k === type) ? type : '';
  const found = pool.filter((x) => words.every((w) => x.hay.includes(w)));
  const hits = found.filter((x) => !only || x.e.kind === only).map((x) => x.e);
  const elsewhere = only ? found.length - hits.length : 0;
  const at = Math.max(0, hits.findIndex((e) => idOf(e) === picked));
  const chosen: DirEntry | undefined = hits[at];
  const pictures = hits.some((e) => e.image);

  const move = (d: number, wrap = false) => {
    if (!hits.length) return;
    const n = wrap ? (at + d + hits.length) % hits.length : Math.min(hits.length - 1, Math.max(0, at + d));
    setPicked(idOf(hits[n]));
  };
  useEffect(() => { list.current?.querySelector?.('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [picked, only, dir]);

  useFloorKeys({ scopes: ['map', 'room', 'item', 'find'] }, {
    'find.close': () => (q ? setQ('') : onClose()),
    'find.prev': () => move(-1, true), 'find.next': () => move(1, true), 'find.pageUp': () => move(-PAGE), 'find.pageDown': () => move(PAGE),
    // Enter on a filter button presses that button; anywhere else it opens the selected record.
    'find.go': () => {
      const f = document.activeElement;
      if (f instanceof HTMLButtonElement && f.closest('dialog') && f.dataset.record === undefined) f.click();
      else if (chosen) onPick(chosen);
    },
  });

  return (
    <DeskDialog title="Browse records" variant="browse" onClose={onClose}>
      <label className={s.local} role="search">
        <Icon name="search" />
        <input data-first="" type="search" autoFocus value={q} onChange={(e) => { setQ(e.currentTarget.value); setPicked(null); }} placeholder="Find a record by name, type or room"
          aria-label="Find record" role="combobox" aria-expanded="true" aria-controls="desk-browse-list" aria-activedescendant={chosen ? `browse-${idOf(chosen)}` : undefined} />
        <small role="status">{dir && !dir.failed ? `${hits.length} of ${only ? kinds.find(([k]) => k === only)?.[1] : pool.length}` : ''}</small>
      </label>
      <div className={s.kinds} role="group" aria-label="Type">
        {dir?.failed ? null : <button type="button" aria-pressed={!only} onClick={() => setType('')}>All <span>{pool.length}</span></button>}
        {kinds.map(([k, n]) => <button key={k} type="button" aria-pressed={only === k} onClick={() => setType(k)}>{KIND_LABEL[k] ?? k} <span>{n}</span></button>)}
      </div>
      <div className={s.split} data-pictures={pictures || undefined}>
        <div className={s.list} id="desk-browse-list" role="listbox" aria-label="Records" ref={list}>
          {!dir ? <p className={s.note} role="status">Reading the records…</p> : hits.map((e, i) => (
            <button type="button" role="option" data-record="" id={`browse-${idOf(e)}`} tabIndex={-1} aria-selected={i === at} key={idOf(e)} onClick={() => onPick(e)} onPointerMove={() => { if (i !== at) setPicked(idOf(e)); }}>
              <Picture e={e} className={s.face} />
              <span><b>{e.name}</b><small>{only ? dir.rooms[e.room] ?? '' : `${KIND_LABEL[e.kind] ?? e.kind} \u00b7 ${dir.rooms[e.room] ?? ''}`}</small></span>
              {e.kind === kind && e.key === current ? <em>Open now</em> : null}
            </button>
          ))}
          {dir?.failed ? (
            <p className={s.note} role="alert">The list of records could not be read ({dir.failed}).<button type="button" onClick={onRetry}>Try again</button></p>
          ) : dir && !hits.length ? (
            <p className={s.note}>
              No {only ? (KIND_LABEL[only] ?? only).toLowerCase() : 'record'} matches{q ? ` \u201C${q}\u201D` : ''}.
              {elsewhere ? <button type="button" onClick={() => setType('')}>Show {elsewhere} in other types</button> : null}
            </p>
          ) : null}
        </div>
        {pictures ? <aside className={s.preview} aria-hidden="true">{chosen ? <><Picture e={chosen} className={s.big} /><b>{chosen.name}</b></> : null}</aside> : null}
      </div>
      <footer className={s.foot}><span><kbd>{'\u2191'}</kbd> <kbd>{'\u2193'}</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> {q ? 'clear' : 'close'}</span></footer>
    </DeskDialog>
  );
}
