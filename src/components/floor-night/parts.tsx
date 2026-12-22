'use client';

import { memo, useMemo, type CSSProperties, type ReactNode } from 'react';
import { ArtImg, GameImg } from '@/components/floor/plan/pictures';
import { variantFor, type ArtResolver } from '@/components/floor/plan/symbols';
import { stepLook, type RoomSummary } from '@/components/floor/plan/summary';
import type { Entry } from '@/components/floor/hall/docket';
import { askOf } from '@/components/floor/shell/needsYou';
import { glowOf, nameOf, partsOf, wrongOf, type Question } from './reading';
import type { PlacedRoom } from './layout';
import n from './night.module.css';

/** `bad` = work that exists and did not pass; `miss` = a target that is not met. Red only when the owner asks what is wrong. */
type Lamp = 'done' | 'part' | 'todo' | 'unknown' | 'bad' | 'miss';
const CELL = { w: 10, h: 14, gx: 4, gy: 4 };
/** A tight room keeps every window by drawing them smaller; items are grouped only when that is not enough. */
const MINI = { w: 7, h: 10, gx: 3, gy: 3 };
type Cell = typeof CELL;

/** One lamp per item (or per production step), in the order done, partial, missing, not looked at. */
function lampsOf(s: RoomSummary): Lamp[] {
  if (s.steps?.length) return s.steps.map((x) => { const l = stepLook(x); return l === 'proven' ? 'done' : l === 'blocked' ? 'bad' : l === 'todo' ? 'todo' : 'part'; });
  const p = s.progress;
  if (!p) return [];
  const of = (k: Lamp, c: number) => Array.from({ length: c }, () => k);
  return [...of('done', p.done), ...of('part', p.partial), ...of(p.missed ? 'miss' : 'todo', p.todo), ...of('unknown', p.unknown ?? 0)];
}

/** How many items one window stands for in this space (1 wherever they all fit). */
export function windowScale(total: number, width: number, rows: number, cell: Cell = CELL): number {
  const cells = colsIn(width, cell) * rows;
  // A note takes the place of about four windows.
  return total <= cells ? 1 : Math.ceil(total / Math.max(1, cells - (cell === MINI ? 5 : 4)));
}

const colsIn = (width: number, c: Cell = CELL) => Math.max(1, Math.floor((width + c.gx) / (c.w + c.gx)));

/** Grouped windows keep the true proportions: each kind gets its share, by largest remainder. */
function grouped(lamps: readonly Lamp[], per: number): Lamp[] {
  if (per === 1) return [...lamps];
  const kinds = (['done', 'part', 'bad', 'miss', 'todo', 'unknown'] as const).map((k) => { const x = lamps.filter((l) => l === k).length / per; return { k, n: Math.floor(x), rest: x % 1 }; });
  let left = Math.ceil(lamps.length / per) - kinds.reduce((c, x) => c + x.n, 0);
  for (const x of [...kinds].sort((a, b) => b.rest - a.rest)) if (left > 0 && x.rest > 0) { x.n++; left--; }
  return kinds.flatMap((x) => Array.from({ length: x.n }, () => x.k));
}

/** What one room can say in its box: the name always, then every window, then the figure, then its symbol. */
interface Fit { fig: 0 | 1 | 2; rows: number; art: number; word: boolean; mini: boolean; side: boolean }
const PAD = 12, NAME_PX = 7.7, NAME_LH = 17, FIG_H = [0, 25, 42] as const;
function fitRoom(s: RoomSummary, w: number, h: number): Fit {
  const inner = w - PAD * 2, lamps = lampsOf(s).length;
  const lines = (width: number) => { let n = 1, at = 0; for (const x of drawn(s).split(' ')) { const l = x.length * NAME_PX; if (at && at + l > width) { n++; at = 0; } at += l + 4; } return n; };
  const room = h - 19 - lines(inner - 18) * NAME_LH;
  const needs = (c: Cell) => (lamps ? Math.ceil(lamps / colsIn(inner, c)) : 0), fits = (c: Cell) => needs(c) * (c.h + c.gy) + 5 <= room;
  const mini = needs(CELL) <= 4 && !fits(CELL), c = mini ? MINI : CELL, need = needs(c), want = need > 4 ? 2 : need;
  const rowsH = (n: number) => (n ? n * (c.h + c.gy) + 5 : 0);
  const sizes: Fit['fig'][] = !s.valueText ? [0] : w >= 180 && h >= 124 ? [2, 1, 0] : [1, 0];
  const fig = sizes.find((f) => room - FIG_H[f] >= rowsH(want) + 4) ?? 0;
  const rows = Math.max(1, Math.min(want || 1, Math.floor((room - FIG_H[fig] - 5) / (c.h + c.gy))));
  // The symbol stands right of the name and the figure, above the windows; it is left out before it touches either.
  const longest = Math.max(...drawn(s).split(' ').map((x) => x.length * NAME_PX), stateWord(s).length * 6.6, fig === 2 ? s.valueText.length * 21 + (s.unit.length * 6) : fig ? s.valueText.length * 12 + s.unit.length * 6 : 60);
  const tall = h - 16 - rowsH(want ? rows : 0), wide = inner - Math.max(longest, Math.min(inner * 0.5, 96)) - 4;
  const art = Math.min(tall, wide, 116);
  const still = h - 19 - lines(inner - art) * NAME_LH - FIG_H[fig] - rowsH(want ? rows : 0) >= -1;
  const word = !!stateWord(s) && room >= 17 * Math.ceil((stateWord(s).length * 6.3) / inner) + 4;
  // No height for a row under the name: the windows stand beside it.
  const side = lamps > 0 && room < MINI.h + 5 && nameOf(s).length * NAME_PX + lamps * (MINI.w + MINI.gx) + 8 <= inner;
  return { fig, rows, word, mini, side, art: art >= 42 && still ? Math.floor(art) : 0 };
}

export function Windows({ s, width, rows, mini }: { s: RoomSummary; width: number; rows: number; mini?: boolean }) {
  const lamps = lampsOf(s);
  if (!lamps.length) return null;
  const per = windowScale(lamps.length, width, rows, mini ? MINI : CELL);
  const shown = grouped(lamps, per);
  return (
    <span className={n.windows} data-mini={mini || undefined} aria-hidden="true">
      {shown.map((l, i) => <i key={i} data-l={l} style={{ '--i': i } as CSSProperties} />)}
      {per > 1 && <small>{per} each</small>}
    </span>
  );
}

/** Why a room has no number, in the read model's own words ("design drafted", "design confirmed"). */
const stateWord = (s: RoomSummary) => (s.state === 'decision-only' ? s.sub.split(',')[0] : s.state === 'no-source' ? 'not measured' : s.state === 'proposed' ? 'proposed' : '');
/** A slash stays with the word before it. */
const drawn = (s: RoomSummary) => nameOf(s).replace(/ \/ /g, '\u00A0/ ');

/** What a room holds, in words: the counts its windows draw. */
export function countWords(s: RoomSummary): string {
  if (!s.progress) return s.sub;
  const { done, partial, todo, words, unknown } = s.progress;
  return [[done, words[0]], [partial, words[1]], [todo, words[2]], [unknown ?? 0, 'not looked at']].filter(([c]) => c).map(([c, w]) => `${c} ${w}`).join(', ');
}

export interface RoomCellProps {
  r: PlacedRoom; q: Question; art: ArtResolver; waits: number; held: number; u: number; lead: boolean; lit: boolean; dim: boolean; on: boolean;
  onPick: (id: string) => void;
}

function RoomCellImpl({ r, u, q, art, waits, held, lead, lit, dim, on, onPick }: RoomCellProps) {
  const { s } = r, fit = useMemo(() => fitRoom(r.s, r.w / u, r.h / u), [r, u]), wrong = wrongOf(s);
  const mark = q === 'you' && waits ? `${waits}` : q === 'wrong' && held ? 'agent' : '';
  const say = [nameOf(s), s.valueText && `${s.valueText} ${s.unit}`, countWords(s), waits && `${waits} waiting for you`, wrong && `${wrong} not passed`, held && `an agent holds ${held}`].filter(Boolean).join('. ');
  return (
    <button type="button" className={n.room} data-id={s.id} data-side={fit.side || undefined} data-narrow={r.w < 100 * u || undefined} data-state={s.state} data-lead={lead || undefined} data-lit={lit || undefined} data-dim={dim || undefined} data-on={on || undefined}
      data-mute={(q === 'you' && !waits) || (q === 'wrong' && !wrong && !held) || undefined} aria-pressed={on} aria-label={say} onClick={() => onPick(s.id)}
      style={{ left: r.x, top: r.y, width: r.w + 1, height: r.h + 1, '--glow': glowOf(s).toFixed(3) } as CSSProperties}>
      {fit.art > 0 && <span className={n.art} style={{ width: fit.art * u, height: fit.art * u }}><ArtImg art={art} symbol={s.symbol} variant={variantFor(s.state)} /></span>}
      <span className={n.name} style={{ maxWidth: r.w - (PAD * 2 + (fit.art || (r.w < 100 * u ? 0 : 18))) * u }}>{drawn(s)}</span>
      {fit.fig > 0 && <span className={n.fig} data-big={fit.fig === 2 || undefined}><b>{s.valueText}</b><em>{s.money ? 'on AI' : s.unit.replace(/ authored$/, '')}</em></span>}
      {!s.valueText && fit.word && <span className={n.state}>{stateWord(s)}</span>}
      {partsOf(s) > 0 && <Windows s={s} width={r.w / u - PAD * 2} rows={fit.rows} mini={fit.mini} />}
      {mark && <span className={n.mark} data-kind={q}>{mark}</span>}
    </button>
  );
}
export const RoomCell = memo(RoomCellImpl);

export function Panel({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return <section className={n.panel}><header><h2>{title}</h2>{sub && <span>{sub}</span>}</header>{children}</section>;
}

/** One room read closely: its counts, the game's own pictures of it, and what waits there. */
export function RoomSheet({ s, waits, art, img, href, hallHref, onClose }: {
  s: RoomSummary; waits: readonly Entry[]; art: ArtResolver; img: (path: string) => string; href: string; hallHref: (e: Entry) => string; onClose: () => void;
}) {
  const pics = s.images.slice(0, 8), more = s.images.length - pics.length;
  return (
    <section className={`${n.panel} ${n.sheet}`} aria-label={nameOf(s)}>
      <header><h2>{nameOf(s)}</h2><button type="button" className={n.x} onClick={onClose} aria-label="Close the room">{'\u00D7'}</button></header>
      <div className={n.sheetTop}>
        <span className={n.sheetArt}><ArtImg art={art} symbol={s.symbol} variant={variantFor(s.state)} /></span>
        <p>{s.valueText && <b>{s.valueText}</b>}<span>{s.valueText ? s.unit : stateWord(s)}</span></p>
      </div>
      <Windows s={s} width={282} rows={4} />
      <p className={n.count}>{countWords(s)}</p>
      {pics.length > 0 && <div className={n.pics}>{pics.map((p, i) => <span key={`${p.path}-${i}`} title={p.name} data-state={p.state}><GameImg src={img(p.path)} alt={p.name} vacantClass={n.vacant} /></span>)}</div>}
      {more > 0 && <p className={n.count}>{more} more pictures in the room</p>}
      {waits.length > 0 && (
        <div className={n.sheetWaits}>
          <h3>{waits.length === 1 ? 'One thing waits here' : `${waits.length} things wait here`}</h3>
          {waits.slice(0, 3).map((e) => <a key={e.id} href={hallHref(e)}>{askOf(e)}</a>)}
        </div>
      )}
      <a className={n.go} href={href}>Open the room</a>
    </section>
  );
}
