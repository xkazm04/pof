/**
 * The pieces a proof is made of, shared by the reader beside the board and the full record: verbatim quotes with the
 * document they come from in words, linked names, the facets of a row, and the request to hand to an agent. Quotes
 * render through the escape-safe Markdown reader, never as HTML.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LoreEvidence } from '@pof-std/contracts';
import type { FloorL2Index } from '@/lib/floor/types';
import type { FloorSource } from '../data/floorSource';
import { TellLore } from '../thoughts/TellLore';
import { MarkdownInline } from '@/components/floor/md/Markdown';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { Board, Cell, Row } from '@/lib/floor/lore/model';
import { THREAD_FLAG_WORD, facetLong, facetWord, holeGlyph, sentence, timelineWord } from '@/lib/floor/lore/words';
import { citeOf, excerptWords, noteWords, quoteWords, type CiteIndex } from '@/lib/floor/lore/cite';
import { plainQuote } from '@/lib/floor/lore/plain';
import { holeTitle } from '@/lib/floor/lore/holes';
import { shortName } from './LoreRow';
import { cx, type L2Target } from './select';
import type { Faces } from './load';
import { Icon } from './Icon';
import g from './LoreBoard.module.css';
import s from './LoreReader.module.css';

export interface ReaderActions {
  /** Select on the board: `cast:<id>`, `event:<id>`, `hole:<id>`, ... */
  go: (key: string) => void;
  hole: (id: string) => void;
  clear: () => void;
  open: (t: L2Target) => void;
  /** A row's full record. */
  record: (n: number) => void;
  /** The Sources sheet, at one citation, with the passage or the title as it is stored. */
  source: (path: string | null, said?: string) => void;
  preview: (id: string | null) => void;
}
export interface Proof {
  b: Board;
  ix: FloorL2Index | null;
  gameId: string;
  cites: CiteIndex;
  acts: ReadonlySet<string>;
  faces: Faces;
  /** The index of the game's pages could not be read: no button to a page can be drawn. */
  noPages: boolean;
  source: FloorSource;
  /** How an entry is spoken about here: with a thought (`tell`), a request to copy (`copy`: staged data, no composer), or not at all. */
  hand: 'tell' | 'copy' | 'none';
  a: ReaderActions;
}
/** The entry's own way to an agent, where the page can send a thought. */
export function Speak({ p, k, name, label }: { p: Proof; k: string; name: string; label?: string }) {
  return p.hand === 'tell' ? <TellLore key={k} gameId={p.gameId} source={p.source} entry={{ key: k, name }} label={label} /> : null;
}
/** Why the button to a page of its own is not there. */
export function NoPages({ p }: { p: Proof }) {
  return p.noPages ? <p className={s['lx-basis']} data-role="lore-no-pages">The list of this game’s pages could not be read, so no button here opens one. Reload to try again.</p> : null;
}

export function Quote({ p, x, lab }: { p: Proof; x: { source?: string; excerpt?: string }; lab?: string }) {
  const c = x.source ? citeOf(p.cites, x.source) : null;
  const status = x.excerpt && x.source?.startsWith('status:') ? plainQuote(excerptWords(x.source, x.excerpt, p.acts), p.b.ids) : null;
  const quote = x.excerpt ? plainQuote(quoteWords(x.excerpt), p.b.ids) : null;
  return (
    <blockquote className={s['lx-q']}>
      {lab && <small>{lab}</small>}
      {x.excerpt && (status ? <p>{status}</p> : quote ? <p>“<MarkdownInline text={quote} />”</p>
        : <p className={s['lx-code']}>The passage is written for the project’s tools. Read it under Sources.</p>)}
      {c && <cite><button type="button" aria-label={`${c.words}. Show the source`} onClick={() => p.a.source(c.path, x.excerpt)}>{c.words}</button></cite>}
    </blockquote>
  );
}
/** The further quotes for one claim: the first few, and a press for the rest. */
export function AlsoQuotes({ p, xs, first }: { p: Proof; xs: readonly LoreEvidence[]; first: number }) {
  const [all, setAll] = useState(false);
  const rest = xs.length - first;
  return (
    <>
      {xs.slice(0, all ? xs.length : first).map((x, i) => <Quote key={i} p={p} x={x} lab="Also" />)}
      {rest > 0 && <button type="button" className={s['lx-raw']} data-role="lore-more-quotes" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer quotes' : `Show ${rest} more ${rest === 1 ? 'quote' : 'quotes'}`}</button>}
    </>
  );
}
export const Quotes = ({ p, xs }: { p: Proof; xs: readonly LoreEvidence[] }) => <>{xs.map((x, i) => <Quote key={i} p={p} x={x} />)}</>;

export function StWord({ st, prop }: { st: 'done' | 'partial' | 'missing' | 'unknown'; prop?: string }) {
  return <span className={cx(g, 'lx-st', `st-${st}`)}><i className={cx(g, 'k', `f-${st}`, prop && 'f-prop')} />{facetWord(st)}{prop ? ` · only a ${prop}` : ''}</span>;
}
export function TlWord({ st }: { st: 'written' | 'outlined' | 'missing' }) {
  return <span className={cx(g, 'lx-st', st === 'missing' && 'st-missing')}><i className={cx(g, 'k', `t-${st}`)} />{timelineWord(st)}</span>;
}

/** A row's picture from its own room; nothing when it has none (a generated symbol never stands in for a person). */
export function Face({ p, r, big }: { p: Proof; r: Row; big?: boolean }) {
  const l1 = 'l1' in r.raw ? r.raw.l1 : undefined;
  const src = l1 ? p.faces.get(`${l1.node}/${l1.id}`) : undefined;
  const [bad, setBad] = useState('');
  if (!src || bad === src) return null;
  // A game picture served as-is (the record's own art); next/image would re-encode it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={cx(s, 'lx-face', big && 'big')} src={src} alt="" loading="lazy" decoding="async" onError={() => setBad(src)} />;
}

function Chip({ p, k, label, cls }: { p: Proof; k: string; label: string; cls?: string }) {
  return <button type="button" className={cx(s, 'lx-chip', cls)} data-go={k} onClick={() => p.a.go(k)}>{label}</button>;
}
const nameOf = (b: Board, key: string) => { const r = b.byKey.get(key); return r ? shortName(r) : key.split(':').slice(1).join(':'); };

/** Linked rows of one kind; a mention of an id the document does not carry is dropped, never drawn. */
export function RowChips({ p, title, prefix, ids }: { p: Proof; title: string; prefix: string; ids: readonly string[] }) {
  const known = ids.filter((id) => p.b.byKey.has(`${prefix}:${id}`));
  return <Rel title={title} n={known.length}>{known.map((id) => <Chip key={id} p={p} k={`${prefix}:${id}`} label={nameOf(p.b, `${prefix}:${id}`)} />)}</Rel>;
}
export function EventChips({ p, title, at }: { p: Proof; title: string; at: readonly number[] }) {
  return (
    <Rel title={title} n={at.length}>
      {at.map((i) => { const t = p.b.ev[i]; return <Chip key={t.id} p={p} k={`event:${t.id}`} label={`#${t.order} ${t.label.split(':')[0]}`} cls={`t-${t.state}`} />; })}
    </Rel>
  );
}
export function Rel({ title, n, children }: { title: string; n: number; children: ReactNode }) {
  return n ? <section className={s['lx-rel']}><h3>{title} <b>{n}</b></h3><div className={s['lx-chips']}>{children}</div></section> : null;
}
export function HolesAbout({ p, test }: { p: Proof; test: (rows: number[], evs: number[]) => boolean }) {
  const gs = p.b.lore.gaps.filter((x) => { const h = p.b.holeRows.get(x.id); return !!h && test(h.rows, h.evs); });
  return <Rel title="Holes about it" n={gs.length}>{gs.map((x) => <Chip key={x.id} p={p} k={`hole:${x.id}`} label={`${holeGlyph(x.kind)} ${holeTitle(p.b, x)}`} cls="hole" />)}</Rel>;
}

const NOWHERE = 'No document has a place for it, so nobody can say whether it is missing.';

function Facet({ p, k, f, focus }: { p: Proof; k: string; f: Cell; focus: boolean }) {
  const st = f.state ?? 'unknown', note = noteWords(f.note, p.b.ids);
  return (
    <section className={cx(s, 'lx-fx', focus && 'focus', st === 'partial' && 'dashed', st === 'missing' && 'bad')} data-focus={focus ? '' : undefined} data-facet={k}>
      <h3>{facetLong(k)}<StWord st={st} prop={f.prop} /></h3>
      {(f.excerpt || f.source) && <Quote p={p} x={f} />}
      <AlsoQuotes p={p} xs={f.also ?? []} first={1} />
      {note && <p className={s['lx-note']}>{note}</p>}
      {st === 'unknown' && !note && <p className={s['lx-note']}>{NOWHERE}</p>}
    </section>
  );
}

/** What the documents say about a row, one section per facet; a thread reads as planted, then paid off. */
export function Facets({ p, r, focus }: { p: Proof; r: Row; focus?: string }) {
  if (r.sec !== 'threads') return <>{r.keys.map((k) => <Facet key={`${r.key}:${k}`} p={p} k={k} f={r.f[k]} focus={focus === k} />)}</>;
  const t = r.raw, note = noteWords(t.note, p.b.ids), pay = focus === 'payoff';
  return (
    <>
      <section className={cx(s, 'lx-fx', focus === 'setup' && 'focus')} data-focus={focus === 'setup' ? '' : undefined}>
        <h3>Planted<StWord st={t.setup.length ? 'done' : 'unknown'} /></h3>
        <Quotes p={p} xs={t.setup} />
        {!t.setup.length && <p className={s['lx-note']}>Where it is planted is not recorded.</p>}
      </section>
      <section className={cx(s, 'lx-fx', pay && 'focus', t.payoffState === 'missing' && 'bad', t.payoffState === 'outlined' && 'dashed')} data-focus={pay ? '' : undefined}>
        <h3>Paid off<TlWord st={t.payoffState} /></h3>
        <Quotes p={p} xs={t.payoff} />
        {!t.payoff.length && <p className={s['lx-note']}>No document is quoted for how it pays off.</p>}
      </section>
      {t.conflictWith && <section className={cx(s, 'lx-fx', 'bad')}><h3>Contradicted by</h3><Quotes p={p} xs={t.conflictWith} /></section>}
      {(t.flags.length > 0 || note) && (
        <section className={s['lx-fx']}>
          <h3>Standing</h3>
          {t.flags.map((f) => <p key={f} className={s['lx-note']}>{THREAD_FLAG_WORD[f] ?? sentence(f)}.</p>)}
          {note && <p className={s['lx-note']}>{note}</p>}
        </section>
      )}
    </>
  );
}

/** Copies a plain request for the reader's own agent. Nothing is sent: the button says what happened. */
export function CopyAsk({ text, label = 'Copy a request for your agent' }: { text: string; label?: string }) {
  const [got, setGot] = useState<'' | 'ok' | 'no'>('');
  const t = useRef<number | null>(null);
  useEffect(() => () => { if (t.current !== null) window.clearTimeout(t.current); }, []);
  if (!text) return null;
  const say = (x: 'ok' | 'no') => { setGot(x); if (t.current !== null) window.clearTimeout(t.current); t.current = window.setTimeout(() => setGot(''), UI_TIMEOUTS.copyFeedback); };
  const copy = () => {
    if (!navigator.clipboard) { say('no'); return; }
    navigator.clipboard.writeText(text).then(() => say('ok'), () => say('no'));
  };
  return (
    <button type="button" className={cx(s, 'lx-act2', got === 'ok' && 'did')} data-copy="" onClick={copy}>
      <Icon name={got === 'ok' ? 'check' : 'copy'} size={15} /><span aria-live="polite">{got === 'ok' ? 'Copied: paste it to your agent' : got === 'no' ? 'The browser blocked the copy' : label}</span>
    </button>
  );
}
