/**
 * A lore row's full record, at its own address (`at=codex/<kind>:<id>/record`): the page a thread, a faction, or a
 * person or place that lives only in the documents does not have anywhere else. Left: everything the documents say
 * about it, quoted. Right: the slice of the Stripboard it belongs to (itself, then everyone and everything it names),
 * read against the same story line, then its holes and events. Characters and zones keep their own pages; this one
 * links to them.
 */
import { useEffect, useMemo, useRef, type CSSProperties, type MouseEvent, type Ref } from 'react';
import type { LoreFacetState } from '@pof-std/contracts';
import { FACET_COLS, SECS, type Board, type Row } from '@/lib/floor/lore/model';
import { ActBand, Strips } from './StoryHead';
import { Letters, Rules } from './LoreGrid';
import { LoreRow } from './LoreRow';
import { createHot, type HotStore } from './hot';
import { related } from './marks';
import { facetLong, facetShort, holeAsk, holeGlyph, nextCell, sentence } from '@/lib/floor/lore/words';
import { cx, l2ForRow } from './select';
import { askForRow, askable } from './ask';
import { quoteWords } from '@/lib/floor/lore/cite';
import { holeTitle } from '@/lib/floor/lore/holes';
import { plainQuote } from '@/lib/floor/lore/plain';
import { MarkdownInline } from '@/components/floor/md/Markdown';
import { CopyAsk, Face, Facets, NoPages, Speak, StWord, TlWord, type Proof } from './proof';
import { rowKind } from './LoreReader';
import { Symbol } from './LoreMast';
import { Icon } from './Icon';
import g from './LoreBoard.module.css';
import { backsOntoRoom } from '../shell/route';
import { LORE_ROOM } from '../shell/useLoreRoom';
import s from './LoreRecord.module.css';
import rd from './LoreReader.module.css';

const NONE: ReadonlySet<number> = new Set();
const HEAD: Readonly<Record<Row['sec'], string>> = { cast: 'People', places: 'Places', threads: 'Threads', factions: 'Factions' };

const HEAD_ONE: Readonly<Record<Row['sec'], string>> = { cast: 'This character', places: 'This place', threads: 'This thread', factions: 'This faction' };

/** A slice section's heading: its name, the facet letters over their cells, and what the letters stand for. */
function Letterhead({ b, sec, label, n }: { b: Board; sec: Row['sec']; label: string; n?: number }) {
  return (
    <div className={cx(g, 'lx-shead') + ' ' + s.shead} role="row">
      <div className={g['lx-sname']} role="rowheader" aria-colindex={1}><b>{label}</b>{n ? <span>{n}</span> : null}</div>
      <div className={g['lx-fs']}>{b.keysOf[sec].map((k, i) => <span key={k} className={cx(g, 'lx-ch', 'lx-fh')} role="columnheader" aria-colindex={i + 2} aria-label={facetLong(k)} >{facetShort(k)}<span className={g['lx-tip']} aria-hidden="true"><b>{facetLong(k)}</b></span></span>)}</div>
      <div className={g['lx-stext']} aria-hidden="true"><Letters keys={b.keysOf[sec]} /></div>
    </div>
  );
}

/** One figure of the record's head: a count the row itself carries. */
function Fig({ n, label, bad }: { n: number; label: string; bad?: boolean }) {
  return <div className={cx(s, 'fig', bad && 'bad')}><b>{n}</b><span>{label}</span></div>;
}

function figures(b: Board, r: Row, holes: number) {
  const out = r.sec === 'factions'
    ? [<Fig key="m" n={r.raw.members.length} label={r.raw.members.length === 1 ? 'member' : 'members'} />, <Fig key="t" n={r.raw.territory.length} label={r.raw.territory.length === 1 ? 'place held' : 'places held'} />]
    : r.sec === 'threads'
      ? [<Fig key="c" n={r.raw.characters.length} label={r.raw.characters.length === 1 ? 'character' : 'characters'} />, <Fig key="e" n={r.ev.length} label={r.ev.length === 1 ? 'payoff event' : 'payoff events'} />]
      : [<Fig key="w" n={r.states.filter((x) => x === 'done').length} label={`of ${r.states.length} written`} />, <Fig key="e" n={r.ev.length} label={r.ev.length === 1 ? 'story event' : 'story events'} />];
  // No hole can name a faction, so a faction carries no figure for them.
  if (r.sec !== 'factions') out.push(<Fig key="h" n={holes} label={holes === 1 ? 'hole' : 'holes'} bad={holes > 0} />);
  return out;
}

/** The board's own rows for everything this row names, by section, on the same story line. */
function Slice({ p, r, hot, box }: { p: Proof; r: Row; hot: HotStore; box: Ref<HTMLDivElement> }) {
  const { b } = p;
  const groups = useMemo(() => {
    const rows = [...new Set(related(b, r))].map((k) => b.byKey.get(k)).filter((x): x is Row => !!x && x.n !== r.n);
    return SECS.map((sec) => ({ sec, rows: rows.filter((x) => x.sec === sec.id).sort((x, y) => x.n - y.n) })).filter((x) => x.rows.length);
  }, [b, r]);
  const own = useMemo(() => ({ csel: NONE, lit: NONE, rel: new Set(r.ev), found: NONE, tab: -1 }), [r]);
  return (
    <div className={s.slice}>
      <div ref={box} style={{ '--lx-cols': b.cols } as CSSProperties} role="grid" aria-label={`${r.name} and everything it names, against the story`}>
        <div className={cx(g, 'lx-hrow', 'lx-hacts')} role="row"><div className={g['lx-hl']} role="rowheader" aria-colindex={1} aria-colspan={FACET_COLS + 1}><b className={s.on}>On the story line</b></div><ActBand b={b} on={null} /></div>
        <div className={cx(g, 'lx-hrow', 'lx-hstrips')} role="row"><div className={cx(g, 'lx-hl', 'lx-hkey')} role="rowheader" aria-colindex={1} aria-colspan={FACET_COLS + 1}><div><b className={g['lx-tlword']}>Story order →</b></div></div><Strips b={b} m={own} hot={hot} /></div>
        {r.sec !== 'factions' && (
          <div className={g['lx-sec']} role="rowgroup" aria-label={HEAD_ONE[r.sec]}><Rules b={b} /><Letterhead b={b} sec={r.sec} label={HEAD_ONE[r.sec]} /><LoreRow b={b} r={r} mark="sel" tab="n" /></div>
        )}
        {groups.map(({ sec, rows }) => (
          <div key={sec.id} className={g['lx-sec']} role="rowgroup" aria-label={HEAD[sec.id]}>
            {sec.id !== 'factions' && <Rules b={b} />}
            <Letterhead b={b} sec={sec.id} label={HEAD[sec.id]} n={rows.length} />
            {rows.map((x) => <LoreRow key={x.n} b={b} r={x} mark="" tab={r.sec === 'factions' && x === groups[0].rows[0] ? 'n' : ''} />)}
          </div>
        ))}
      </div>
      {!groups.length && <p className={s.none}>No document ties it to a character, a place or a thread.</p>}
    </div>
  );
}

/** The whole row as one state: written when every cell is, missing or unknown when nothing else is known, else started. */
const standing = (r: Row): LoreFacetState => (r.states.every((x) => x === r.states[0]) ? r.states[0] ?? 'unknown' : 'partial');

export interface LoreRecordProps {
  p: Proof;
  r: Row;
  heroSrc: string;
  onBack: () => void;
  sliceRef: Ref<HTMLDivElement>;
}

export function LoreRecord({ p, r, heroSrc, onBack, sliceRef }: LoreRecordProps) {
  const { b } = p, root = useRef<HTMLElement>(null);
  const hot = useMemo(() => createHot(), []);
  const l2 = l2ForRow(p.ix, r);
  const holes = b.lore.gaps.filter((x) => b.holeRows.get(x.id)?.rows.includes(r.n));
  useEffect(() => { root.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }); }, [r.n]);
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target instanceof Element ? e.target : null;
    const strip = t?.closest<HTMLElement>('[data-z="h"],[data-z="e"]');
    if (strip) { p.a.go(`event:${b.ev[Number(strip.dataset.i)].id}`); return; }
    const act = t?.closest<HTMLElement>('[data-act]');
    if (act?.dataset.act) { p.a.go(`act:${act.dataset.act}`); return; }
    const row = t?.closest<HTMLElement>('[data-r]');
    if (row && Number(row.dataset.r) !== r.n) p.a.record(Number(row.dataset.r));
  };
  const face = <Face p={p} r={r} big />;
  return (
    <article ref={root} className={s.record} data-role="lore-record" data-key={r.key} aria-label={r.name}>
      <header className={s.head}>
        <button type="button" className={s.back} onClick={onBack}><Icon name="back" size={16} />{backsOntoRoom(LORE_ROOM) ? 'Lore' : 'Back'} <kbd>Esc</kbd></button>
        <div className={s.id}>
          {'l1' in r.raw && r.raw.l1 ? face : <Symbol src={heroSrc} className={s.symbol} />}
          <div>
            <div className={g['lx-eye']}><i />{rowKind(r)}</div>
            <h1 tabIndex={-1}>{r.name}</h1>
            <div className={s.stand}>
              <span className={s.next}><StWord st={standing(r)} />{nextCell(r)}</span>
              {r.sec === 'threads' ? <><span>{r.raw.setup.length ? <>Planted <StWord st="done" /></> : 'Planting not recorded'}</span><span>Paid off <TlWord st={r.raw.payoffState} /></span></>
                : r.sec === 'factions' ? <span>{r.raw.leader ? <>Led by <b>{b.byKey.get(`cast:${r.raw.leader}`)?.name ?? r.raw.leader}</b></> : 'No document names a leader'}{r.raw.proposal ? ' · only proposed so far' : ''}</span>
                  : (r.dm.w || r.docOnly) ? <span>{sentence([r.dm.w, r.docOnly ? 'not in the game data yet' : ''].filter(Boolean).join(', '))}</span> : null}
            </div>
          </div>
        </div>
        <div className={s.figs}>{figures(b, r, holes.length)}</div>
        <div className={s.acts}>
          {l2 && <button type="button" className={rd['lx-l2']} data-l2={l2.join('|')} onClick={() => p.a.open(l2)}><Icon name="open" size={15} />{r.sec === 'cast' ? 'Character page' : 'Zone page'} <kbd>O</kbd></button>}
          <Speak p={p} k={r.key} name={r.name} />
          {p.hand === 'copy' && askable(b, r) && <CopyAsk text={askForRow(b, r, p.gameId)} label="Copy a request to finish it" />}
          {'l1' in r.raw && r.raw.l1 && <NoPages p={p} />}
        </div>
      </header>
      <div className={s.main}>
        <section className={s.says} aria-label="What the documents say">
          <h2>What the documents say</h2>
          <Facets p={p} r={r} />
        </section>
        <div className={s.right} onClick={onClick}>
          <Slice p={p} r={r} hot={hot} box={sliceRef} />
          <div className={s.under}>
            {holes.length > 0 && (
              <section className={s.wide}>
                <h2>Holes about it <b>{holes.length}</b></h2>
                <ul className={s.holes}>
                  {holes.map((x) => (
                    <li key={x.id}><button type="button" className={cx(rd, 'lx-hole')} onClick={(e) => { e.stopPropagation(); p.a.go(`hole:${x.id}`); }}>
                      <span className={cx(rd, 'lx-hg', `hk-${x.kind}`)} aria-hidden="true">{holeGlyph(x.kind)}</span><span className={rd['lx-ht']}>{holeTitle(b, x)}</span><small><b>{holeAsk(x.kind)}</b></small>
                    </button></li>
                  ))}
                </ul>
              </section>
            )}
            {r.ev.length > 0 && (
              <section className={s.wide}>
                <h2>{r.sec === 'threads' ? 'Where it pays off' : 'In the story'} <b className={s.soft}>{r.ev.length}</b></h2>
                <ol className={s.events}>
                  {r.ev.map((i) => {
                    const t = b.ev[i], quote = r.ev.length <= 8 && t.excerpt && !t.source.startsWith('status:') ? plainQuote(quoteWords(t.excerpt), b.ids) : null;
                    return (
                      <li key={t.id}><button type="button" onClick={(e) => { e.stopPropagation(); p.a.go(`event:${t.id}`); }}>
                        <i className={cx(g, 'k', `t-${t.state}`)} /><span className={s.no}>#{t.order}</span><span className={s.label}>{t.label}</span>
                        {quote && <p><MarkdownInline text={quote} /></p>}
                      </button></li>
                    );
                  })}
                </ol>
              </section>
            )}
            {!holes.length && !r.ev.length && <p className={s.none}>No document ties {r.sec === 'factions' ? 'the faction itself to a story event' : 'it to a story event or a hole'}.</p>}
          </div>
        </div>
      </div>
    </article>
  );
}
