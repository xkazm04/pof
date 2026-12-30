'use client';

/** The right-hand side of Find: the selected place large, what is known about it, and where Enter goes. */
import { memo } from 'react';
import f from './Find.module.css';
import { coverageOf, type FindDoc } from './docs';
import { Marked, type MediaUrl } from './FindRow';
import { ArtImg, GameImg } from '../plan/pictures';
import type { ArtResolver } from '../plan/symbols';
import { COVERAGE_STATE, normalizeState } from '@/lib/floor/states';

/** What Enter does, in words. */
export function openWord(d: FindDoc): string {
  if (d.kind === 'canon') return 'Open the canon entry';
  if (d.at.layer === 'hall') return 'Open in the Hall';
  if (d.kind === 'lore') return d.at.layer === 'item' && d.at.key.endsWith('/record') ? 'Open the record' : `Open in ${d.where}`;
  if (d.at.layer === 'item') return 'Open the record';
  if (d.kind !== 'area') return `Open ${d.where}`;
  return d.type === 'Place' ? `Open the ${d.name}` : 'Open the room';
}

export const FindPreview = memo(function FindPreview({ doc, checking, inside, art, media, mark, onOpen }: { doc: FindDoc; checking?: boolean; inside: readonly FindDoc[]; art: ArtResolver; media: MediaUrl; mark: RegExp | null; onOpen: (d: FindDoc) => void }) {
  const cover = coverageOf(doc);
  const noPage = doc.kind === 'row' && doc.at.layer === 'room';
  return (
    <>
      <div className={f.about}>
        {doc.image ? <span className={f.picture}><GameImg key={doc.image} src={media(doc.g, doc.image, 384)} alt={doc.name} vacantClass={f.vacant} loading="eager" /></span>
          : doc.images?.length ? <span className={f.sheet} data-n={Math.min(6, doc.images.length)}>{doc.images.map((p) => <GameImg key={p} src={media(doc.g, p, 132)} alt="" vacantClass={f.vacant} loading="eager" />)}</span>
            : doc.symbol ? <span className={f.symbol} data-small={doc.kind !== 'area' || undefined}><ArtImg art={art} symbol={doc.symbol.key} variant={doc.symbol.v} /></span> : null}
        <p className={f.eyebrow}>{doc.type} {'\u00B7'} {doc.gameTitle}</p>
        <h2>{doc.name}</h2>
        {doc.sub && <p>{doc.sub}</p>}
        {doc.note && doc.note !== doc.sub && <p className={f.note}><Marked text={doc.note} mark={mark} /></p>}
        {checking ? <p className={f.said}>Checking the Hall{'\u2026'}</p> : (doc.answer ?? doc.draft) && <div className={f.said}><b>{doc.answer ? 'The answer' : 'Drafted, waits for you'}</b><p><Marked text={doc.answer ?? doc.draft ?? ''} mark={mark} /></p></div>}
        {inside.length > 0 && <div className={f.inside}><b>Inside</b><ul>{inside.map((d) => <li key={d.id}>{d.name}</li>)}</ul></div>}
        {cover.length > 0 && (
          <dl className={f.states}>
            {cover.map((x) => { const s = COVERAGE_STATE[normalizeState(x.state)]; return <div key={x.label} data-state={normalizeState(x.state)}><dt>{x.label}</dt><dd><i aria-hidden="true">{s.glyph}</i>{s.word}</dd></div>; })}
          </dl>
        )}
      </div>
      <div className={f.launch}>
        {noPage && <p>It has no page of its own, so this opens its room.</p>}
        <button type="button" className={f.solid} onClick={() => onOpen(doc)}>{openWord(doc)}</button>
      </div>
    </>
  );
});
