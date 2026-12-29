'use client';

/**
 * The Punchcard's content: the act line when browsing one act, one control line, the filter tags while something
 * narrows the list, and the room in the presentation chosen for it (the table, its patterns, pictures, cards, or a
 * story's acts) over a one-line footer. Every presentation opens a record the same way: a plain click opens its page
 * and remembers the row, a modified click opens the same address in a new tab.
 */
import { useCallback, useMemo, type RefObject } from 'react';
import type { Facet, FloorL1 } from '@/lib/floor/types';
import type { Entry, RoomIndex } from '../model/catalog';
import { attributeColumns, filterWords, modesOf, sortKind, sortWords } from '../model/columns';
import { fmt, label } from '../model/text';
import { patternName, PAGE_SIZE, type Order } from '../model/view';
import { Icon } from '../parts/Icon';
import { ActsOverview } from './ActsOverview';
import { Cards } from './Cards';
import { HandOverButton } from './HandOverButton';
import { Inspector } from './Inspector';
import { NoMatch, Paging, Paper } from './Paging';
import { Pictures } from './Pictures';
import { PunchControls, Tabs, type ViewTabs } from './PunchControls';
import { PunchTable } from './PunchTable';
import type { RowCtx } from './PunchRow';
import { PlannedRow } from './StoryCells';
import type { PunchApi } from './usePunchView';
import c from './controls.module.css';
import s from './punchcard.module.css';

export interface PunchcardProps {
  idx: RoomIndex;
  collection: FloorL1;
  punch: PunchApi;
  ctx: RowCtx;
  tabs: ViewTabs | null;
  /** The room's margin note (partial rooms, fixture-only rooms) and the merged-lines search wording. */
  margin: string;
  placeholder: string;
  searchRef?: RefObject<HTMLInputElement | null>;
  linkOf: (d: Entry) => { kind: string; key: string } | null;
  onOpenL2: (kind: string, key: string) => void;
  onLens: (i: number) => void;
  onFilters: () => void;
  onImage: (d: Entry) => void;
  onHover: (d: Entry | null, pattern: boolean) => void;
}

/** The sort a column heading set, in words; null while one of the select's own choices is on. */
function columnOrder(order: Order, idx: RoomIndex, ctx: RowCtx): string | null {
  const desc = order.startsWith('-');
  const key = desc ? order.slice(1) : order;
  if (['source', 'name', 'work', 'least'].includes(key)) return null;
  if (!key.startsWith('@')) return `${label(key)}: ${sortWords(sortKind(attributeColumns(idx).find((a) => a.key === key) ?? { key, numeric: false }), desc)}`;
  const i = idx.fs.findIndex((f) => f.key === key.slice(1));
  return i < 0 ? null : `${ctx.shortLabels[i]}: ${sortWords('coverage', desc)}`;
}

const SHOW_WORD = { gaps: 'Incomplete only', clear: 'Complete only', reported: 'Reported done only', unknown: 'Unknown only' } as const;

export function Punchcard(p: PunchcardProps) {
  const { idx, punch, ctx, linkOf, onOpenL2 } = p;
  const { view, derived, leave, toggleSel } = punch;
  const patterns = view.mode === 'patterns';
  const overview = derived.overview && !patterns;
  const open = useCallback((d: Entry, top = 0) => {
    const l = linkOf(d);
    if (!l) { toggleSel(d.id); return; }
    leave(d.id, top);
    onOpenL2(l.kind, l.key);
  }, [linkOf, onOpenL2, leave, toggleSel]);
  /** The button that cleared the list is gone with it: the reader goes on in the search field. */
  const { searchRef } = p;
  const toSearch = () => searchRef?.current?.focus();
  const act = idx.acts.find((d) => d.row.act === view.act);
  const name = useCallback((d: Entry) => patternName(idx, d, (i) => ctx.shortLabels[i]), [idx, ctx]);
  const modes = useMemo(() => modesOf(idx), [idx]);
  const attrs = useMemo(() => attributeColumns(idx), [idx]);
  const rows = patterns ? [] : (punch.shown as Entry[]);

  const inspector = (d: Entry) => (
    <Inspector
      d={d} idx={idx} ctx={ctx} actName={idx.acts.find((x) => x.row.act === d.row.act)?.name}
      onAct={punch.chooseAct} onPattern={punch.choosePattern} onImage={p.onImage}
    />
  );
  const filters = Object.entries(view.filter).map(([k, v]) => {
    const f: Facet | undefined = k.startsWith('@') ? idx.fs.find((x) => x.key === k.slice(1)) : undefined;
    const what = f ? ctx.shortLabels[idx.fs.indexOf(f)] : label(k);
    return { k, words: `${what} \u00B7 ${f ? (v === 'gap' ? 'Incomplete' : label(v)) : filterWords(idx, k, v)}` };
  });
  const tags = filters.map(({ k, words }) => (
    <button key={k} type="button" className={c.ftag} onClick={() => punch.removeFilter(k)}>{words}<Icon name="close" size={14} /></button>
  ));
  if (view.pattern) tags.push(<button key="p" type="button" className={c.ftag} onClick={() => punch.choosePattern(null)}>Same pattern <Icon name="close" size={14} /></button>);

  const notes = [
    ...(p.margin ? [{ text: p.margin }] : []),
    // The collection's own note explains its reference rows: it is that figure's hint, not a second sentence.
    ...(idx.refs ? [{ text: `${fmt(idx.refs)} Diablo I reference${idx.refs === 1 ? '' : 's'} \u00B7 Do not ship`, hint: p.collection.note ?? 'Their values are read from Diablo I to balance against. They may not ship as they are.' }]
      // The first clause; its particulars (which files, who mends it) are the hint.
      : p.collection.note && !p.tabs ? [{ text: p.collection.note.split(' (')[0], hint: p.collection.note }] : []),
  ];
  const total = derived.total;
  const start = derived.page * PAGE_SIZE;
  const shown = punch.shown.length;
  const turn = JSON.stringify([derived.page, view.order, view.q, view.show, view.filter, view.pattern, view.act, view.mode]);
  const range = total > PAGE_SIZE ? `${fmt(start + 1)}\u2013${fmt(start + shown)} of ${fmt(total)}` : fmt(total);
  const one = total === 1;
  const noun = patterns ? `${one ? 'pattern' : 'patterns'} over ${fmt(derived.visible.length)} records`
    : overview ? (one ? 'act' : 'acts') : idx.hasActs ? (one ? 'record' : 'records') : one ? 'entry' : 'entries';
  const planned = !patterns && !overview && start + shown >= total ? <PlannedRow c={p.collection} /> : null;

  // Everything the search, filters and coverage choice keep, every page of it; the act overview lists acts, not records.
  const listed = [
    ...(view.q ? [`search \u201C${view.q}\u201D`] : []), ...(view.show === 'all' ? [] : [SHOW_WORD[view.show]]),
    ...filters.map((f) => f.words), ...(view.pattern ? ['Same pattern'] : []), ...(act ? [act.name] : []),
  ].join(' \u00B7 ');
  const hand = (short: boolean) => <HandOverButton collection={p.collection} entries={overview ? idx.storyEntries : derived.visible} filter={listed} short={short} />;

  // A handful of records needs no search, sort or pages: the cards are the whole room.
  if (view.mode === 'cards' && !punch.narrowed && total > 0 && !idx.entries.some((d) => d.row.searchWords)) {
    return (
      <div className={s.content}>
        <div className={c.controls}>{p.tabs && <Tabs tabs={p.tabs} />}{hand(p.tabs !== null)}</div>
        <Cards rows={rows} ctx={ctx} attrs={attrs} sel={view.sel} onRow={open} onHover={p.onHover} />
        {planned}
        {notes.length > 0 && <p className={s.cardNotes}>{notes.map((n) => <span key={n.text} data-hint={n.hint}>{n.text}</span>)}</p>}
      </div>
    );
  }

  let body;
  if (total === 0) {
    const narrowing = [...filters.map((f) => f.words), ...(view.pattern ? ['Same pattern'] : []), ...(view.show === 'all' ? [] : [SHOW_WORD[view.show]])];
    body = (
      <NoMatch q={view.q} onClearSearch={() => { punch.setQuery(''); toSearch(); }} filters={narrowing}
        onClearFilters={() => { punch.clearFilters(); toSearch(); }} onReset={() => { punch.reset(); toSearch(); }} />
    );
  }
  else if (view.mode === 'cards') body = <Cards rows={rows} ctx={ctx} attrs={attrs} sel={view.sel} onRow={open} onHover={p.onHover} />;
  else if (overview) body = <ActsOverview idx={idx} acts={rows} ctx={ctx} onOpen={open} onAct={punch.chooseAct} onBeat={punch.locate} />;
  else if (view.mode === 'pictures') body = <Pictures rows={rows} ctx={ctx} sel={view.sel} place={punch.place} turn={turn} onRow={open} onImage={p.onImage} onHover={p.onHover} />;
  else {
    body = (
      <PunchTable
        idx={idx} ctx={ctx} rows={rows} patterns={patterns ? (punch.shown as [string, Entry[]][]) : null}
        headName={idx.hasActs ? 'Beat or quest' : 'Name'} sel={view.sel} order={view.order}
        byAct={idx.hasActs && !view.act && view.order === 'source' && !view.q}
        filtered={(k) => Boolean(view.filter[`@${k}`])} questMatrix={p.collection.node === 'quests'} place={punch.place} turn={turn}
        onRow={open} onPattern={punch.choosePattern} onSort={punch.cycleOrder} onLens={p.onLens} onHover={p.onHover}
        patternName={name} inspector={inspector} after={planned}
      />
    );
  }

  return (
    <div className={s.content}>
      {act && (
        <div className={s.actnav}>
          <button type="button" onClick={() => punch.chooseAct(null)}><Icon name="back" />All acts</button>
          <b>{act.name}</b>
          <span className={s.ellipsis} data-hint={act.sub} data-hint-clip="">{act.sub}</span>
        </div>
      )}
      <PunchControls
        tabs={p.tabs} q={view.q} placeholder={p.placeholder} onQuery={punch.setQuery} inputRef={p.searchRef}
        show={view.show} counts={derived.counts} onShow={punch.setShow}
        filterCount={Object.keys(view.filter).length} onFilters={p.onFilters}
        order={view.order} columnOrder={columnOrder(view.order, idx, ctx)} onOrder={punch.setOrder}
        modes={modes} mode={overview ? 'acts' : view.mode} story={idx.hasActs} onMode={punch.setMode} hand={hand(true)}
      />
      {derived.found !== undefined ? <p role="status">{fmt(derived.found)} {derived.found === 1 ? 'record matches' : 'records match'}</p> : null}
      {tags.length > 0 && (
        <div className={c.aux}>
          {tags}
          <button type="button" className={c.reset} onClick={punch.reset}>Reset</button>
        </div>
      )}
      <Paper>
        {body}
        <Paging
          range={range} noun={noun} hidden={derived.hidden} onShowAll={punch.showAll}
          notes={notes} page={derived.page} pages={derived.pages} onPage={punch.setPage}
        />
      </Paper>
    </div>
  );
}
