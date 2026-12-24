'use client';

/**
 * The room's sheets (the prototype's `room.js` `lens`, `catalog.js` `filters`, `sources`, the picture sheet): a
 * column's coverage filter with counts and bars, the Filters form over the room's fields and facets, the room's
 * sources and how coverage is measured, and a row's picture at size.
 */
import { useState } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import { COVERAGE_STATE } from '@/lib/floor/states';
import { passes, type Entry, type Filters, type RoomIndex } from '../model/catalog';
import { filterWords } from '../model/columns';
import { fmt, label } from '../model/text';
import { ArtImg } from '../parts/ArtImg';
import { Sheet } from '../parts/Sheet';
import { StateWord } from '../parts/StateMark';
import c from '../punchcard/controls.module.css';
import s from './sheets.module.css';

const LENS_VALUES = ['', 'gap', 'done', 'reported', 'partial', 'missing', 'unknown', 'n/a'] as const;
const STATE_VALUES = ['gap', 'missing', 'partial', 'reported', 'done', 'unknown', 'n/a'] as const;

export function LensSheet({ idx, facet, active, onPick, onClose }: {
  idx: RoomIndex; facet: number; active: Filters; onPick: (value: string) => void; onClose: () => void;
}) {
  const f = idx.fs[facet];
  const k = `@${f.key}`;
  const total = idx.storyEntries.length || 1;
  return (
    <Sheet title={f.label} onClose={onClose}>
      {f.derivedFrom && f.derivedFrom.length > 0 && <p>{`From the ${f.derivedFrom.length === 1 ? 'step' : 'steps'} ${f.derivedFrom.join(', ')}`}</p>}
      <div className={s.lens}>
        {LENS_VALUES.filter((v) => v !== 'reported' || idx.storyEntries.some((d) => passes(d, { [k]: v }))).map((v, j) => {
          const n = idx.storyEntries.filter((d) => !v || passes(d, { [k]: v })).length;
          return (
            <button key={v || 'all'} type="button" disabled={!n} className={(active[k] ?? '') === v ? s.chosen : undefined} onClick={() => onPick(v)}>
              {j < 2 ? (j === 0 ? 'All states' : 'Incomplete') : <StateWord raw={v} />}
              <span><i style={{ width: `${(n * 100) / total}%` }} /></span>
              <b>{fmt(n)}</b>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

export function FilterSheet({ idx, title, active, onApply, onClose }: {
  idx: RoomIndex; title: string; active: Filters; onApply: (f: Filters) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({ ...active });
  const set = (k: string, v: string) => setDraft((d) => {
    const next = { ...d };
    if (v) next[k] = v; else delete next[k];
    return next;
  });
  const pictures = idx.storyEntries.some((d) => Boolean(d.row.image));
  return (
    <Sheet title={`Filter ${title}`} onClose={onClose}>
      <form className={s.form} onSubmit={(e) => { e.preventDefault(); onApply(draft); }}>
        <div className={s.fields}>
          {idx.options.map(([k, values]) => (
            <label key={k}>{label(k)}
              <select className={c.select} value={draft[k] ?? ''} onChange={(e) => set(k, e.target.value)}>
                <option value="">All</option>
                {values.map((v) => <option key={v} value={v}>{filterWords(idx, k, v)}</option>)}
              </select>
            </label>
          ))}
          {pictures && (
            <label>Image
              <select className={c.select} value={draft.picture ?? ''} onChange={(e) => set('picture', e.target.value)}>
                <option value="">All</option><option value="yes">With picture</option><option value="no">No picture</option>
              </select>
            </label>
          )}
          {idx.fs.map((f) => (
            <label key={f.key}>{f.label}
              <select className={c.select} value={draft[`@${f.key}`] ?? ''} onChange={(e) => set(`@${f.key}`, e.target.value)}>
                <option value="">All states</option>
                {STATE_VALUES.filter((v) => v !== 'reported' || idx.entries.some((d) => d.states.includes('reported'))).map((v) => <option key={v} value={v}>{v === 'gap' ? 'Incomplete' : COVERAGE_STATE[v].word}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className={s.actions}>
          <button type="button" className={c.quiet} onClick={() => setDraft({})}>Clear all</button>
          <button type="submit" className={c.solid}>Apply filters</button>
        </div>
      </form>
    </Sheet>
  );
}

export function SourcesSheet({ title, gameTitle, note, collection, idx, areaSource, onClose }: {
  title: string; gameTitle: string; note: string; collection: FloorL1 | null; idx: RoomIndex | null; areaSource?: string; onClose: () => void;
}) {
  // How many decisions sit in which state is the mast's to say, not a source.
  const facts = (collection?.facts ?? []).filter((f) => !/^status dimensions/.test(f.source));
  const fs = idx?.fs ?? [];
  return (
    <Sheet title={`${title} \u00B7 ${gameTitle}`} onClose={onClose}>
      {/* The room's margin shows the first sentence of `partial`; here the whole of it stands once. */}
      {note && !collection?.partial?.startsWith(note) && <p>{note}</p>}
      {idx && idx.refs > 0 && <p>{`${fmt(idx.refs)} Diablo I reference rows. Reference values only. Do not ship.`}</p>}
      {collection?.note && <p>{collection.note}</p>}
      {collection?.partial && <p>{collection.partial}</p>}
      {facts.map((f, i) => (
        <div key={i} className={s.fact}>
          <b>{f.label}</b>
          <strong>{f.value === undefined ? 'Not stated' : `${typeof f.value === 'number' ? fmt(f.value) : f.value}${f.unit ? ` ${f.unit}` : ''}`}</strong>
          <span>{[f.note, f.source].filter(Boolean).join(' ')}</span>
        </div>
      ))}
      {fs.length > 0 && (
        <>
          <h3>Coverage</h3>
          <p>Incomplete includes partial or missing coverage in any main column. Unknown and N/A never create a gap. Production steps are shown separately.</p>
          {fs.map((f) => <div key={f.key} className={s.fact}><b>{f.label}</b><span>{f.source}</span></div>)}
        </>
      )}
      <h3>Source</h3>
      <p>{collection?.source ?? areaSource ?? 'No source yet'}</p>
    </Sheet>
  );
}

export function ImageSheet({ d, src, onClose }: { d: Entry; src: string; onClose: () => void }) {
  return (
    <Sheet title={d.name} onClose={onClose}>
      <ArtImg className={s.zoomed} src={src} alt={d.name} vacant={<p role="status">The picture file could not be read.</p>} />
      <p>{typeof d.row.imageFrom === 'string' ? d.row.imageFrom : 'Game artwork'}</p>
    </Sheet>
  );
}
