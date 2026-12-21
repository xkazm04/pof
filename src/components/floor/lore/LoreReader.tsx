/**
 * The Stripboard's reader (right): the named holes by kind, or the proof of whatever is selected (a row's facets with
 * their verbatim quotes and sources, an event, a hole's evidence, a stretch of the story). Every quote is drawn as
 * written: its inline marks render through the escape-safe Markdown reader, never as HTML.
 */
import type { ReactNode, Ref } from 'react';
import type { LoreEvidence } from '@pof-std/contracts';
import type { FloorL2Index } from '@/lib/floor/types';
import { MarkdownInline } from '@/components/floor/md/Markdown';
import type { Board, Row } from './model';
import { SECS } from './model';
import { HOLE_KINDS, ORDER_BASIS, THREAD_FLAG_WORD, actLabel, facetLong, facetWord, holeGlyph, holeWord, sentence, timelineWord } from './words';
import { cx, l2ForAct, l2ForEvent, l2ForRow, type L2Target, type Sel } from './select';
import { Icon } from './Icon';
import g from './LoreBoard.module.css';
import s from './LoreReader.module.css';

export interface ReaderActions {
  go: (key: string) => void;
  hole: (id: string) => void;
  clear: () => void;
  open: (t: L2Target) => void;
  preview: (id: string | null) => void;
}

function Quote({ x, lab }: { x: LoreEvidence & { excerpt?: string }; lab?: string }) {
  const src = String(x.source ?? '');
  return (
    <blockquote className={s['lx-q']}>
      {lab && <small>{lab}</small>}
      {x.excerpt && <p>“<MarkdownInline text={x.excerpt} />”</p>}
      {src && <cite>{src.startsWith('status:') ? `status snapshot · ${src.slice(7)}` : src}</cite>}
    </blockquote>
  );
}

function Chip({ k, label, cls, a }: { k: string; label: string; cls?: string; a: ReaderActions }) {
  return <button type="button" className={[s['lx-chip'], cls ? s[cls] ?? '' : ''].join(' ')} data-go={k} onClick={() => a.go(k)}>{label}</button>;
}

function Rel({ title, chips }: { title: string; chips: ReactNode[] }) {
  return chips.length ? <section className={s['lx-rel']}><h3>{title} <b>{chips.length}</b></h3><div className={s['lx-chips']}>{chips}</div></section> : null;
}

function Back({ a }: { a: ReaderActions }) {
  return <button type="button" className={s['lx-back']} data-clear="" onClick={a.clear}><Icon name="back" size={14} />All holes <kbd>Esc</kbd></button>;
}

function L2Button({ t, label, a }: { t: L2Target | null; label: string; a: ReaderActions }) {
  return t ? <button type="button" className={s['lx-l2']} data-l2={t.join('|')} onClick={() => a.open(t)}><Icon name="open" size={15} />{label} <small>L2</small></button> : null;
}

function StWord({ st, prop }: { st: 'done' | 'partial' | 'missing' | 'unknown'; prop?: string }) {
  return <span className={cx(g, 'lx-st', `st-${st}`)}><i className={cx(g, 'k', `f-${st}`, prop && 'f-prop')} />{facetWord(st)}{prop ? ` · ${prop}` : ''}</span>;
}

function HoleList({ b, sel, a }: { b: Board; sel: Sel | null; a: ReaderActions }) {
  const gaps = b.lore.gaps;
  return (
    <>
      <div className={s['lx-rhead']}><h2 tabIndex={-1}>Holes <b>{gaps.length}</b></h2><span>named by the documents, each with its evidence · point to light them on the board</span></div>
      <div className={s['lx-rscroll']}>
        <ol className={s['lx-holes']}>
          {HOLE_KINDS.map((k) => {
            const gs = gaps.filter((x) => x.kind === k);
            if (!gs.length) return null;
            return [
              <li key={k} className={s['lx-hk']}><span className={cx(s, 'lx-hg', `hk-${k}`)}>{holeGlyph(k)}</span>{holeWord(k)} <b>{gs.length}</b></li>,
              ...gs.map((x) => {
                const hr = b.holeRows.get(x.id), n = (hr?.rows.length ?? 0) + (hr?.evs.length ?? 0);
                return (
                  <li key={x.id}>
                    <button type="button" className={cx(s, 'lx-hole', `hk-${k}`)} data-hole-id={x.id} aria-current={sel?.t === 'hole' && sel.id === x.id ? 'true' : undefined}
                      onClick={() => a.hole(x.id)} onPointerEnter={() => a.preview(x.id)} onPointerLeave={() => a.preview(null)} onFocus={() => a.preview(x.id)} onBlur={() => a.preview(null)}>
                      <span className={s['lx-hg']}>{holeGlyph(k)}</span><span className={s['lx-ht']}>{x.title}</span>
                      <small>{n ? `${n} on the board` : 'not on the board'}</small>
                    </button>
                  </li>
                );
              }),
            ];
          })}
        </ol>
      </div>
    </>
  );
}

function evChip(b: Board, i: number, a: ReaderActions) {
  const t = b.ev[i];
  return <Chip key={`ev${i}`} k={`event:${t.id}`} label={`#${t.order} ${t.label.split(':')[0]}`} cls={`t-${t.state}`} a={a} />;
}
const name = (b: Board, key: string) => b.byKey.get(key)?.name ?? key.split(':').slice(1).join(':');

function HolesAbout({ b, test, a }: { b: Board; test: (rows: number[], evs: number[]) => boolean; a: ReaderActions }) {
  const gs = b.lore.gaps.filter((x) => { const h = b.holeRows.get(x.id); return !!h && test(h.rows, h.evs); });
  return <Rel title="Named holes" chips={gs.map((x) => <Chip key={x.id} k={`hole:${x.id}`} label={`${holeGlyph(x.kind)} ${x.title}`} cls="hole" a={a} />)} />;
}

function ProofRow({ b, r, focusKey, ix, a }: { b: Board; r: Row; focusKey?: string; ix: FloorL2Index | null; a: ReaderActions }) {
  const sec = SECS.find((x) => x.id === r.sec);
  const l2 = l2ForRow(ix, r);
  const chip = (prefix: string, id: string) => <Chip key={prefix + id} k={`${prefix}:${id}`} label={name(b, `${prefix}:${id}`)} a={a} />;
  const meta: ReactNode[] = [];
  if (r.sec === 'cast') {
    const x = r.raw;
    if (x.faction) meta.push(<Chip key="fc" k={`faction:${x.faction}`} label={name(b, `faction:${x.faction}`)} a={a} />, x.factionBasis ? <small key="fb" className={s['lx-basis']}>{`inferred: ${x.factionBasis}`}</small> : null);
    x.docs.forEach((d, i) => meta.push(<span key={`d${i}`} className={s['lx-doc']} title={d.doc}>{d.tag || d.status}</span>));
  }
  if (r.sec === 'places' && r.raw.acts.length) meta.push(<span key="acts" className={s['lx-doc']}>{r.raw.acts.map((x) => actLabel(x)[1]).join(', ')}</span>);
  if ('proposal' in r.raw && r.raw.proposal) meta.push(<span key="prop" className={cx(s, 'lx-doc', 'dm-prop')}>proposal</span>);
  return (
    <>
      <div className={s['lx-rhead']}>
        <Back a={a} />
        <div className={s['lx-pk']}>{sentence(sec?.one)}{r.kind && r.sec !== 'threads' && r.sec !== 'factions' ? ` · ${r.kind}` : ''}{r.docOnly ? ' · only in documents' : ''}</div>
        <h2 className={s['lx-pt']} tabIndex={-1}>{r.name}</h2>
        {meta.length > 0 && <div className={s['lx-meta']}>{meta}</div>}
        <L2Button t={l2} label={r.sec === 'cast' ? 'Open character page' : 'Open zone page'} a={a} />
      </div>
      <div className={s['lx-rscroll']} data-reader-scroll="">
        {r.sec === 'threads' ? (
          <>
            <section className={s['lx-fx']}><h3>Setup <span className={cx(g, 'lx-st', 'st-done')}><i className={cx(g, 'k', 'f-done')} />planted</span></h3>{r.raw.setup.map((q, i) => <Quote key={i} x={q} />)}</section>
            <section className={cx(s, 'lx-fx', focusKey === 'payoff' && 'focus')} data-focus={focusKey === 'payoff' ? '' : undefined}>
              <h3>Payoff <span className={g['lx-st']}><i className={cx(g, 'k', `t-${r.raw.payoffState}`)} />{timelineWord(r.raw.payoffState)}</span></h3>
              {r.raw.payoff.length ? r.raw.payoff.map((q, i) => <Quote key={i} x={q} />) : <p className={s['lx-note']}>No payoff is written.</p>}
              {r.raw.payoffEvents.length > 0 && <div className={s['lx-chips']}>{r.raw.payoffEvents.map((id) => b.evIndex.get(id)).filter((i): i is number => i != null).map((i) => evChip(b, i, a))}</div>}
            </section>
            {r.raw.conflictWith && <section className={s['lx-fx']}><h3>Conflict</h3>{r.raw.conflictWith.map((q, i) => <Quote key={i} x={q} />)}</section>}
            {(r.raw.flags.length > 0 || r.raw.note) && (
              <section className={s['lx-fx']}>
                {r.raw.flags.length > 0 && <p className={s['lx-note']}>Flags: {r.raw.flags.map((f) => THREAD_FLAG_WORD[f] ?? f).join(' · ')}</p>}
                {r.raw.note && <p className={s['lx-note']}>{sentence(r.raw.note)}</p>}
              </section>
            )}
            <Rel title="Characters" chips={r.raw.characters.map((id) => chip('cast', id))} />
          </>
        ) : (
          <>
            {r.keys.map((k) => {
              const f = r.f[k], st = f.state ?? 'unknown';
              return (
                <section key={k} className={cx(s, 'lx-fx', focusKey === k && 'focus', st === 'partial' && 'dashed', st === 'missing' && 'bad')} data-focus={focusKey === k ? '' : undefined}>
                  <h3>{facetLong(k)}<StWord st={st} prop={f.prop} /></h3>
                  {(f.excerpt || f.source) && <Quote x={{ source: f.source ?? '', excerpt: f.excerpt }} />}
                  {(f.also ?? []).slice(0, 1).map((x, i) => <Quote key={i} x={x} lab="also" />)}
                  {f.note && <p className={s['lx-note']}>{sentence(f.note)}</p>}
                  {st === 'unknown' && !f.note && <p className={s['lx-note']}>No document has a slot for it.</p>}
                </section>
              );
            })}
            {r.sec === 'factions' ? (
              <>
                <Rel title="Members" chips={r.raw.members.map((id) => chip('cast', id))} />
                <Rel title="Territory" chips={r.raw.territory.map((id) => chip('place', id))} />
              </>
            ) : (
              <>
                <Rel title="In the story" chips={r.ev.map((i) => evChip(b, i, a))} />
                {r.sec === 'cast' ? (
                  <>
                    <Rel title="Places" chips={r.raw.mentions.places.map((id) => chip('place', id))} />
                    <Rel title="Threads" chips={r.raw.mentions.threads.map((id) => chip('thread', id))} />
                  </>
                ) : r.sec === 'places' ? (
                  <>
                    <Rel title="Characters here" chips={r.raw.mentions.characters.map((id) => chip('cast', id))} />
                    <Rel title="Factions" chips={r.raw.factions.map((id) => chip('faction', id))} />
                  </>
                ) : null}
              </>
            )}
          </>
        )}
        <HolesAbout b={b} test={(rows) => rows.includes(r.n)} a={a} />
      </div>
    </>
  );
}

function ProofEvent({ b, i, ix, a }: { b: Board; i: number; ix: FloorL2Index | null; a: ReaderActions }) {
  const t = b.ev[i];
  return (
    <>
      <div className={s['lx-rhead']}>
        <Back a={a} />
        <div className={s['lx-pk']}>#{t.order} of {b.ev.length} · {actLabel(t.act)[1]}{t.quest ? ` · quest ${t.quest}` : ''}</div>
        <h2 className={s['lx-pt']} tabIndex={-1}>{t.label}</h2>
        <div className={s['lx-meta']}>
          <span className={g['lx-st']}><i className={cx(g, 'k', `t-${t.state}`)} />{timelineWord(t.state)}</span>
          {t.open && <span className={cx(s, 'lx-doc', 'dm-open')}>◆ open</span>}
          {t.proposal && <span className={cx(s, 'lx-doc', 'dm-prop')}>proposal</span>}
          <span className={s['lx-doc']} title={t.orderNote ?? ''}>{ORDER_BASIS[t.orderBasis] ?? t.orderBasis}</span>
        </div>
        <L2Button t={l2ForEvent(ix, t)} label="Open in the quest map" a={a} />
      </div>
      <div className={s['lx-rscroll']}>
        <section className={s['lx-fx']}>
          <Quote x={t} />
          {(t.also ?? []).slice(0, 2).map((x, j) => <Quote key={j} x={x} lab="also" />)}
          {t.note && <p className={s['lx-note']}>{sentence(t.note)}</p>}
          {t.orderNote && <p className={s['lx-note']}>Order: {t.orderNote}</p>}
        </section>
        <Rel title="Characters" chips={t.characters.map((id) => <Chip key={id} k={`cast:${id}`} label={name(b, `cast:${id}`)} a={a} />)} />
        <Rel title="Places" chips={t.places.map((id) => <Chip key={id} k={`place:${id}`} label={name(b, `place:${id}`)} a={a} />)} />
        <Rel title="Threads paid off here" chips={b.lore.threads.filter((x) => x.payoffEvents.includes(t.id)).map((x) => <Chip key={x.id} k={`thread:${x.id}`} label={x.label} a={a} />)} />
        <HolesAbout b={b} test={(_, evs) => evs.includes(i)} a={a} />
      </div>
    </>
  );
}

function ProofHole({ b, id, a }: { b: Board; id: string; a: ReaderActions }) {
  const x = b.lore.gaps.find((h) => h.id === id);
  if (!x) return null;
  const hr = b.holeRows.get(id) ?? { rows: [], evs: [] }, ab = x.about ?? {};
  const lit = hr.rows.length + hr.evs.length
    ? `lit on the board: ${hr.rows.length}${hr.rows.length === 1 ? ' row, ' : ' rows, '}${hr.evs.length}${hr.evs.length === 1 ? ' event' : ' events'}`
    : 'about the project, not one row';
  return (
    <>
      <div className={s['lx-rhead']}>
        <Back a={a} />
        <div className={s['lx-pk']}><span className={cx(s, 'lx-hg', `hk-${x.kind}`)}>{holeGlyph(x.kind)}</span> {holeWord(x.kind)}{x.derived ? ' · derived from the data' : ''}</div>
        <h2 className={s['lx-pt']} tabIndex={-1}>{x.title}</h2>
        <div className={s['lx-meta']}><span className={s['lx-doc']}>{lit}</span></div>
      </div>
      <div className={s['lx-rscroll']}>
        <section className={s['lx-fx']}>
          <h3>Evidence <b>{x.evidence.length}</b></h3>
          {x.evidence.map((q, i) => <Quote key={i} x={q} />)}
          {x.note && <p className={s['lx-note']}>{sentence(x.note)}</p>}
        </section>
        <Rel title="Characters" chips={(ab.characters ?? []).map((c) => <Chip key={c} k={`cast:${c}`} label={name(b, `cast:${c}`)} a={a} />)} />
        <Rel title="Places" chips={(ab.places ?? []).map((p) => <Chip key={p} k={`place:${p}`} label={name(b, `place:${p}`)} a={a} />)} />
        <Rel title="Story events" chips={(ab.timeline ?? []).map((e) => b.evIndex.get(e)).filter((i): i is number => i != null).map((i) => evChip(b, i, a))} />
        <Rel title="Threads" chips={(ab.threads ?? []).map((t) => <Chip key={t} k={`thread:${t}`} label={name(b, `thread:${t}`)} a={a} />)} />
      </div>
    </>
  );
}

function ProofAct({ b, act, ix, a }: { b: Board; act: string; ix: FloorL2Index | null; a: ReaderActions }) {
  const r = b.run[act];
  if (!r) return null;
  const w = r.ix.filter((i) => b.ev[i].state === 'written').length;
  return (
    <>
      <div className={s['lx-rhead']}>
        <Back a={a} />
        <div className={s['lx-pk']}>Stretch of the story · {r.n} events</div>
        <h2 className={s['lx-pt']} tabIndex={-1}>{actLabel(act)[1]}</h2>
        <div className={s['lx-meta']}><span className={s['lx-doc']}>{w} with scene text · {r.n - w} without</span></div>
        <L2Button t={l2ForAct(ix, act)} label="Open the act’s quest map" a={a} />
      </div>
      <div className={s['lx-rscroll']}>
        <ol className={s['lx-evlist']}>
          {r.ix.map((i) => {
            const t = b.ev[i];
            return (
              <li key={t.id}>
                <button type="button" onClick={() => a.go(`event:${t.id}`)}>
                  <i className={cx(g, 'k', `t-${t.state}`)} /><span className={s['lx-eo']}>#{t.order}</span><span>{t.label}</span>
                  {t.open ? <b className={g['fg-open']}>◆</b> : <span />}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}

export interface LoreReaderProps { b: Board; sel: Sel | null; ix: FloorL2Index | null; a: ReaderActions; readerRef: Ref<HTMLElement> }

export function LoreReader({ b, sel, ix, a, readerRef }: LoreReaderProps) {
  let body: ReactNode;
  if (sel?.t === 'row' && b.rows[sel.n]) body = <ProofRow b={b} r={b.rows[sel.n]} focusKey={sel.f} ix={ix} a={a} />;
  else if (sel?.t === 'ev' && b.ev[sel.i]) body = <ProofEvent b={b} i={sel.i} ix={ix} a={a} />;
  else if (sel?.t === 'hole') body = <ProofHole b={b} id={sel.id} a={a} />;
  else if (sel?.t === 'act') body = <ProofAct b={b} act={sel.act} ix={ix} a={a} />;
  else body = <HoleList b={b} sel={sel} a={a} />;
  return <aside ref={readerRef} className={s['lx-reader']} aria-label="Holes and proof" data-role="lore-hole-reader">{body}</aside>;
}
