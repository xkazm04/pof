'use client';

/** One line of Find's list (a hit, a "show all" or a suggested filter) and the marks a query leaves in its words. */
import { memo, type ReactNode } from 'react';
import f from './Find.module.css';
import type { FindDoc } from './docs';
import type { FindItem } from './groups';
import { norm } from './text';
import { ArtImg, GameImg } from '../plan/pictures';
import type { ArtResolver } from '../plan/symbols';

/** `w` is the width it is drawn at in CSS pixels, so a row asks for a small copy and not the whole picture. */
export type MediaUrl = (gameId: string, path: string, w?: number) => string;

/** The words to mark, as one pattern; it only marks from the start of a word, as the search matches first. */
export function markPattern(words: readonly string[]): RegExp | null {
  const w = [...new Set(words.filter((x) => x.length > 1))].slice(0, 12).sort((a, b) => b.length - a.length);
  return w.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${w.map((x) => [...x].join("['\\u2019]?")).join('|')})`, 'giu') : null;
}

export function Marked({ text, mark }: { text: string; mark: RegExp | null }): ReactNode {
  if (!mark) return text;
  return text.split(mark).map((p, i) => (i % 2 ? <mark key={i} className={f.mark}>{p}</mark> : p));
}

/** The words of a long text around the first match, so a hit that does not carry the word in its name says why. */
export function excerpt(text: string | undefined, name: string, words: readonly string[]): string {
  if (!text) return '';
  const inName = norm(name), lower = text.toLowerCase();
  const at = words.filter((w) => w.length > 2 && !inName.includes(w)).map((w) => lower.indexOf(w)).filter((i) => i >= 0);
  if (!at.length) return '';
  const from = Math.max(0, Math.min(...at) - 24), start = from ? text.indexOf(' ', from) + 1 : 0;
  return `${start ? '\u2026' : ''}${text.slice(start, start + 110)}${text.length > start + 110 ? '\u2026' : ''}`;
}

export function Thumb({ doc, art, media }: { doc: FindDoc; art: ArtResolver; media: MediaUrl }) {
  if (doc.image) return <span className={f.thumb} data-is="picture"><GameImg src={media(doc.g, doc.image, 38)} alt="" vacantClass={f.vacant} /></span>;
  if (doc.symbol) return <span className={f.thumb} data-is={doc.kind === 'area' ? 'room' : 'sign'}><ArtImg art={art} symbol={doc.symbol.key} variant={doc.symbol.v} /></span>;
  return <span className={f.thumb} data-is="glyph" aria-hidden="true">{'\u25C6'}</span>;
}

export interface FindRowProps {
  item: FindItem;
  n: number;
  selected: boolean;
  mark: RegExp | null;
  words: readonly string[];
  /** The list mixes places (recent, rooms of several games): say which one. */
  place: 'game' | 'room' | '';
  art: ArtResolver;
  media: MediaUrl;
  onPoint: (item: FindItem, n: number) => void;
  onRun: (item: FindItem) => void;
}

export const FindRow = memo(function FindRow({ item, n, selected, mark, words, place, art, media, onPoint, onRun }: FindRowProps) {
  const common = { role: 'option', id: `floor-find-${n}`, 'data-idx': n, 'aria-selected': selected, onPointerMove: () => { if (!selected) onPoint(item, n); }, onClick: () => onRun(item) } as const;
  if (item.is === 'more') return <div {...common} className={f.more}>{item.label}</div>;
  if (item.is === 'filter') return <div {...common} className={f.filter}><code>{item.code}</code><span>{item.label}</span></div>;
  const d = item.doc;
  const why = excerpt(d.note, d.name, words);
  const sub = [place === 'game' ? d.gameTitle : place === 'room' && d.where !== d.name ? d.where : '', why ? '' : d.sub].filter(Boolean).join(' \u00B7 ');
  return (
    <div {...common} className={f.hit}>
      <Thumb doc={d} art={art} media={media} />
      <span className={f.words}>
        <b><Marked text={d.name} mark={mark} /></b>
        {(sub || why) && <small>{sub}{sub && why ? ' \u00B7 ' : ''}{why && <Marked text={why} mark={mark} />}</small>}
      </span>
      {d.kind !== 'area' && <span className={f.type}>{d.type}</span>}
    </div>
  );
});
