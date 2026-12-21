'use client';

/**
 * Browse records (prototype `detail.js` `browse`, Q0 C79 / D21): every record of the game the directory knows, found by
 * name, kind or key, filtered by type. Enter opens the first hit (a form submit, so no key listener of its own).
 */
import { useMemo, useState } from 'react';
import { Icon } from '../media/Icon';
import type { Directory, DirEntry } from './directory';
import DeskDialog from './DeskDialog';
import { KIND_LABEL } from './labels';
import s from './BrowseDialog.module.css';

const norm = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

export default function BrowseDialog({ dir, gameId, kind, onClose, onPick }: {
  dir: Directory | null; gameId: string; kind: string; onClose: () => void; onPick: (e: DirEntry) => void;
}) {
  const [q, setQ] = useState('');
  const [type, setType] = useState(kind);
  const pool = useMemo(() => {
    const seen = new Set<string>();
    return (dir?.entries ?? []).filter((e) => { const k = `${e.kind}:${e.key}`; if (seen.has(k)) return false; seen.add(k); return true; });
  }, [dir]);
  const kinds = [...new Set(pool.map((e) => e.kind))];
  const hits = pool.filter((e) => (!type || e.kind === type) && norm(`${e.name} ${e.key} ${e.kind} ${e.room}`).includes(norm(q)));
  return (
    <DeskDialog title={`Browse ${gameId}`} variant="browse" onClose={onClose}>
      <form className={s.bar} role="search" onSubmit={(ev) => { ev.preventDefault(); if (hits[0]) onPick(hits[0]); }}>
        <label className={s.local}>
          <Icon name="search" />
          <input type="search" autoFocus value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder="Find a name, role or ID" aria-label="Find record" />
        </label>
        <select aria-label="Type" value={kinds.includes(type) ? type : ''} onChange={(e) => setType(e.currentTarget.value)}>
          <option value="">All types</option>
          {kinds.map((k) => <option key={k} value={k}>{KIND_LABEL[k] ?? k}</option>)}
        </select>
      </form>
      <div className={s.list}>
        {!dir ? <p className={s.note}>Reading the records…</p> : hits.length ? hits.map((e) => (
          <button type="button" key={`${e.kind}:${e.key}`} onClick={() => onPick(e)}>
            {e.image
              // A record's own picture; next/image would re-encode it.
              // eslint-disable-next-line @next/next/no-img-element
              ? <img className={s.face} src={e.image} alt="" loading="lazy" />
              : <span className={s.face}><Icon name={e.kind === 'questmap' ? 'book' : 'file'} /></span>}
            <span><b>{e.name}</b><small>{KIND_LABEL[e.kind] ?? e.kind} · {e.key}</small></span>
            <Icon name="right" />
          </button>
        )) : <p className={s.note}>No matching records.</p>}
      </div>
    </DeskDialog>
  );
}
