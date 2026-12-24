/**
 * The Stripboard's reader (right): the named holes in the order to fix them, or the proof of whatever is selected
 * (a row's facets, an event, a hole's evidence, a part of the story), with the way on: the row's own page, its full
 * record, only its rows on the board, or a request to hand to an agent.
 */
import type { ReactNode, Ref } from 'react';
import type { Row } from '@/lib/floor/lore/model';
import { KIND_LABEL } from '../l2/labels';
import { SECS } from '@/lib/floor/lore/model';
import { ORDER_BASIS, actLabel, holeAsk, holeGlyph, holeWord, plural, sentence } from '@/lib/floor/lore/words';
import { cx, l2ForAct, l2ForEvent, l2ForRow, type L2Target, type Sel } from './select';
import { askForHole, askForRow, askable } from './ask';
import { noteWords } from '@/lib/floor/lore/cite';
import { holeTitle } from '@/lib/floor/lore/holes';
import { AlsoQuotes, CopyAsk, EventChips, Face, Facets, HolesAbout, NoPages, Quote, Quotes, RowChips, Speak, TlWord, type Proof } from './proof';
import { OWNER_HOLES } from '@/lib/floor/loreEntry';
import { plainNote } from '@/lib/floor/lore/plain';
import { HoleList } from './HoleList';
import { Icon } from './Icon';
import g from './LoreBoard.module.css';
import s from './LoreReader.module.css';

function Back({ p }: { p: Proof }) {
  return <button type="button" className={s['lx-back']} data-clear="" onClick={p.a.clear}><Icon name="back" size={14} />All holes <kbd>Esc</kbd></button>;
}
/** Opens a page of its own; without a label it names the kind it opens (an event can lead to an act, a quest or a beat). */
function L2Button({ t, label, p }: { t: L2Target | null; label?: string; p: Proof }) {
  return t ? <button type="button" className={s['lx-l2']} data-l2={t.join('|')} onClick={() => p.a.open(t)}><Icon name="open" size={15} />{label ?? `Open the ${(KIND_LABEL[t[1]] ?? 'page').toLowerCase()}`} <kbd>O</kbd></button> : null;
}

/** "Only these rows" for a selection that touches several. */
export interface OnlyToggle { on: boolean; n: number; set: (on: boolean) => void }
function Only({ only }: { only: OnlyToggle }) {
  return only.n > 0 ? (
    <button type="button" className={cx(s, 'lx-act2', only.on && 'on')} aria-pressed={only.on} data-only="" onClick={() => only.set(!only.on)}>
      <Icon name="rows" size={15} />{only.on ? 'Show every row' : `Only ${only.n === 1 ? 'its row' : `its ${only.n} rows`}`}
    </button>
  ) : null;
}

export function rowKind(r: Row): string {
  const one = sentence(SECS.find((x) => x.id === r.sec)?.one);
  return r.sec === 'cast' || r.sec === 'places' ? `${one} · ${r.kind.replace(/-/g, ' ')}` : one;
}

/** A row's connections, by kind. */
export function RowLinks({ p, r }: { p: Proof; r: Row }) {
  switch (r.sec) {
    case 'cast': return <><EventChips p={p} title="In the story" at={r.ev} />{r.raw.faction && <RowChips p={p} title="Faction" prefix="faction" ids={[r.raw.faction]} />}<RowChips p={p} title="Places" prefix="place" ids={r.raw.mentions.places} /><RowChips p={p} title="Threads" prefix="thread" ids={r.raw.mentions.threads} /></>;
    case 'places': return <><EventChips p={p} title="In the story" at={r.ev} /><RowChips p={p} title="Characters here" prefix="cast" ids={r.raw.mentions.characters} /><RowChips p={p} title="Factions" prefix="faction" ids={r.raw.factions} /></>;
    case 'threads': return <><EventChips p={p} title="Pays off in" at={r.ev} /><RowChips p={p} title="Characters" prefix="cast" ids={r.raw.characters} /></>;
    case 'factions': return <>{r.raw.leader && <RowChips p={p} title="Led by" prefix="cast" ids={[r.raw.leader]} />}<RowChips p={p} title="Members" prefix="cast" ids={r.raw.members} /><RowChips p={p} title="Territory" prefix="place" ids={r.raw.territory} /></>;
  }
}

function ProofRow({ p, r, focusKey }: { p: Proof; r: Row; focusKey?: string }) {
  const l2 = l2ForRow(p.ix, r);
  return (
    <>
      <div className={s['lx-rhead']}>
        <Back p={p} />
        <div className={s['lx-who']}>
          <Face p={p} r={r} />
          <div>
            <div className={s['lx-pk']}>{rowKind(r)}</div>
            <h2 className={s['lx-pt']} tabIndex={-1}>{r.name}</h2>
            {(r.dm.w || r.docOnly) && <p>{sentence([r.dm.w, r.docOnly ? 'not in the game data yet' : ''].filter(Boolean).join(', '))}</p>}
          </div>
        </div>
        <div className={s['lx-acts']}>
          <L2Button t={l2} label={r.sec === 'cast' ? 'Character page' : 'Zone page'} p={p} />
          <button type="button" className={s[l2 ? 'lx-act2' : 'lx-l2']} data-record="" onClick={() => p.a.record(r.n)}><Icon name="record" size={15} />Full record {!l2 && <kbd>O</kbd>}</button>
        </div>
        {'l1' in r.raw && r.raw.l1 && <NoPages p={p} />}
        <Speak p={p} k={r.key} name={r.name} />
      </div>
      <div className={s['lx-rscroll']} data-reader-scroll="">
        <Facets p={p} r={r} focus={focusKey} />
        <RowLinks p={p} r={r} />
        <HolesAbout p={p} test={(rows) => rows.includes(r.n)} />
        {p.hand === 'copy' && askable(p.b, r) && <div className={s['lx-foot']}><CopyAsk text={askForRow(p.b, r, p.gameId)} /></div>}
      </div>
    </>
  );
}

function ProofEvent({ p, i, only }: { p: Proof; i: number; only: OnlyToggle }) {
  const { b } = p, t = b.ev[i], note = noteWords(t.note, b.ids), order = plainNote(t.orderNote ?? '', b.ids);
  return (
    <>
      <div className={s['lx-rhead']}>
        <Back p={p} />
        <div className={s['lx-pk']}>Event {t.order} of {b.ev.length} · {actLabel(t.act)[1]}</div>
        <h2 className={s['lx-pt']} tabIndex={-1}>{t.label}</h2>
        <div className={s['lx-meta']}>
          <TlWord st={t.state} />
          {t.open && <span className={cx(s, 'lx-doc', 'dm-open')}>◆ open question</span>}
          {t.proposal && <span className={cx(s, 'lx-doc', 'dm-prop')}>only proposed</span>}
        </div>
        <div className={s['lx-acts']}><L2Button t={l2ForEvent(p.ix, t)} p={p} /><Only only={only} /></div>
        <NoPages p={p} />
        <Speak p={p} k={`event:${t.id}`} name={t.label} />
      </div>
      <div className={s['lx-rscroll']} data-reader-scroll="">
        <section className={s['lx-fx']}>
          <Quote p={p} x={t} />
          <AlsoQuotes key={t.id} p={p} xs={t.also ?? []} first={2} />
          {note && <p className={s['lx-note']}>{note}</p>}
          <p className={s['lx-note']}>Why it stands here: {ORDER_BASIS[t.orderBasis] ?? t.orderBasis}{order ? ` (${order})` : ''}.</p>
        </section>
        <RowChips p={p} title="Characters" prefix="cast" ids={t.characters} />
        <RowChips p={p} title="Places" prefix="place" ids={t.places} />
        <RowChips p={p} title="Threads paid off here" prefix="thread" ids={b.lore.threads.filter((x) => x.payoffEvents.includes(t.id)).map((x) => x.id)} />
        <HolesAbout p={p} test={(_, evs) => evs.includes(i)} />
      </div>
    </>
  );
}

function ProofHole({ p, id, only }: { p: Proof; id: string; only: OnlyToggle }) {
  const { b } = p, x = b.lore.gaps.find((h) => h.id === id);
  if (!x) return null;
  const hr = b.holeRows.get(id) ?? { rows: [], evs: [] }, ab = x.about ?? {}, note = noteWords(x.note, b.ids), say = holeTitle(b, x);
  const touches = [hr.evs.length ? plural(hr.evs.length, 'event') : '', hr.rows.length ? plural(hr.rows.length, 'row') : ''].filter(Boolean).join(', ');
  const named = (ab.characters?.length ?? 0) + (ab.places?.length ?? 0) + (ab.threads?.length ?? 0) + (ab.timeline?.length ?? 0);
  const lost = named - hr.rows.length - hr.evs.length;
  const gone = lost > 0 ? `It names ${lost === 1 ? 'something' : `${lost} things`} that ${lost === 1 ? 'is' : 'are'} not on this board.` : '';
  return (
    <>
      <div className={s['lx-rhead']}>
        <Back p={p} />
        <div className={s['lx-pk']}><span className={cx(s, 'lx-hg', `hk-${x.kind}`)} aria-hidden="true">{holeGlyph(x.kind)}</span>{holeWord(x.kind)}</div>
        <h2 className={cx(s, 'lx-pt', 'long')} tabIndex={-1}>{say}</h2>
        <p>{sentence(holeAsk(x.kind))}. {touches ? `Lit on the board: ${touches}. ${gone}` : gone || 'It is about the game as a whole, not one row.'}</p>
        <div className={s['lx-acts']}>{p.hand === 'copy' && <CopyAsk text={askForHole(b, id, p.gameId)} />}<Only only={only} /></div>
        <Speak p={p} k={`hole:${x.id}`} name={say} label={OWNER_HOLES.has(x.kind) ? 'Answer this' : undefined} />
      </div>
      <div className={s['lx-rscroll']} data-reader-scroll="">
        <section className={s['lx-fx']}>
          <h3>What the documents say</h3>
          <Quotes p={p} xs={x.evidence} />
          {!x.evidence.length && <p className={s['lx-note']}>No document is quoted for it.</p>}
          {note && <p className={s['lx-note']}>{note}</p>}
          {say !== x.title && <button type="button" className={s['lx-raw']} data-role="lore-as-recorded" onClick={() => p.a.source(null, x.title)}>Read the hole as it is recorded</button>}
        </section>
        <EventChips p={p} title="Story events" at={hr.evs} />
        <RowChips p={p} title="Characters" prefix="cast" ids={ab.characters ?? []} />
        <RowChips p={p} title="Places" prefix="place" ids={ab.places ?? []} />
        <RowChips p={p} title="Threads" prefix="thread" ids={ab.threads ?? []} />
      </div>
    </>
  );
}

function ProofAct({ p, act }: { p: Proof; act: string }) {
  const { b } = p, r = b.run[act];
  if (!r) return null;
  const w = r.ix.filter((i) => b.ev[i].state === 'written').length;
  return (
    <>
      <div className={s['lx-rhead']}>
        <Back p={p} />
        <div className={s['lx-pk']}>Part of the story · {r.n} {r.n === 1 ? 'event' : 'events'}</div>
        <h2 className={s['lx-pt']} tabIndex={-1}>{actLabel(act)[1]}</h2>
        <p>{w ? `${w} of ${r.n} events have a written scene` : 'No event here has a written scene yet'}.</p>
        <div className={s['lx-acts']}><L2Button t={l2ForAct(p.ix, act)} p={p} /></div>
        <NoPages p={p} />
      </div>
      <div className={s['lx-rscroll']} data-reader-scroll="">
        <ol className={s['lx-evlist']}>
          {r.ix.map((i) => {
            const t = b.ev[i];
            return (
              <li key={t.id}>
                <button type="button" onClick={() => p.a.go(`event:${t.id}`)}>
                  <i className={cx(g, 'k', `t-${t.state}`)} /><span className={s['lx-eo']}>#{t.order}</span><span>{t.label}</span>
                  {t.open ? <b className={g['fg-open']} role="img" aria-label="Open question">◆</b> : <span />}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}

export interface LoreReaderProps {
  p: Proof;
  sel: Sel | null;
  only: OnlyToggle;
  /** The address named an entry that is not on the board (any more). */
  gone?: boolean;
  holesBy: 'order' | 'kind';
  onHolesBy: (by: 'order' | 'kind') => void;
  readerRef: Ref<HTMLElement>;
}

export function LoreReader({ p, sel, only, gone, holesBy, onHolesBy, readerRef }: LoreReaderProps) {
  const { b } = p;
  let body: ReactNode;
  if (sel?.t === 'row' && b.rows[sel.n]) body = <ProofRow p={p} r={b.rows[sel.n]} focusKey={sel.f} />;
  else if (sel?.t === 'ev' && b.ev[sel.i]) body = <ProofEvent p={p} i={sel.i} only={only} />;
  else if (sel?.t === 'hole') body = <ProofHole p={p} id={sel.id} only={only} />;
  else if (sel?.t === 'act') body = <ProofAct p={p} act={sel.act} />;
  else body = <>{gone && <p className={s['lx-gone']} role="status" data-role="lore-gone">The entry this link points to is not on the board any more.</p>}<HoleList b={b} a={p.a} by={holesBy} onBy={onHolesBy} sel={null} /></>;
  return <section ref={readerRef} className={s['lx-reader']} aria-label="Holes and proof" data-role="lore-hole-reader">{body}</section>;
}
