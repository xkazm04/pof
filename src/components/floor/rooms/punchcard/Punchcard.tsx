'use client';

/**
 * The Punchcard's content (the prototype's `room.js` `content`): the act line when browsing one act, the controls,
 * the aux line (room notes, Diablo I reference count, filter tags, Reset), and the paper: the acts overview, the
 * table (entries or patterns) or "No matching entries", over the paging footer.
 */
import { useCallback, useMemo, type Ref } from 'react';
import type { Facet, FloorL1 } from '@/lib/floor/types';
import type { CoverageState } from '@/lib/floor/states';
import type { Entry, RoomIndex } from '../model/catalog';
import { fieldText, fmt, label } from '../model/text';
import { patternName, PAGE_SIZE } from '../model/view';
import { Icon } from '../parts/Icon';
import { LEGEND_ORDER } from '../parts/StateMark';
import { ActsOverview, actLegend } from './ActsOverview';
import { Inspector } from './Inspector';
import { NoMatch, Paging, Paper } from './Paging';
import { PunchControls, type ViewTabs } from './PunchControls';
import { PunchTable } from './PunchTable';
import { describeEntry, type RowCtx } from './PunchRow';
import { PlannedRow } from './StoryCells';
import type { PunchApi } from './usePunchView';
import c from './controls.module.css';
import ins from './inspector.module.css';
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
  searchRef?: Ref<HTMLInputElement>;
  linkOf: (d: Entry) => { kind: string; key: string } | null;
  onOpenL2: (kind: string, key: string) => void;
  onLens: (i: number) => void;
  onFilters: () => void;
  onImage: (d: Entry) => void;
  onHover: (d: Entry | null, pattern: boolean) => void;
}

const facetShort = (ctx: RowCtx) => (i: number) => ctx.shortLabels[i];

export function Punchcard(p: PunchcardProps) {
  const { idx, punch, ctx } = p;
  const { view, derived } = punch;
  const patterns = view.mode === 'patterns';
  const overview = derived.overview && !patterns;
  const linked = useCallback((d: Entry) => p.linkOf(d) !== null, [p]);
  const openRow = useCallback((d: Entry) => {
    const l = p.linkOf(d);
    if (l) p.onOpenL2(l.kind, l.key);
    else punch.toggleSel(d.id);
  }, [p, punch]);
  const act = idx.acts.find((d) => d.row.act === view.act);
  const name = useCallback((d: Entry) => patternName(idx, d, facetShort(ctx)), [idx, ctx]);
  const brief = !patterns && !overview && derived.visible.length <= 4 && punch.shown.length > 0 && !ctx.panelless;
  const rows = patterns ? [] : (punch.shown as Entry[]);
  const focus = brief ? rows.find((d) => d.id === view.sel) ?? rows[0] : null;
  const sel = brief ? null : view.sel;
  const legend: readonly CoverageState[] = useMemo(() => (overview
    ? actLegend(idx)
    : LEGEND_ORDER.filter((st) => idx.entries.some((d) => (d.states as readonly string[]).includes(st)))), [overview, idx]);

  const inspector = (d: Entry) => (
    <Inspector
      d={d} idx={idx} ctx={ctx} linked={linked(d)} actName={idx.acts.find((x) => x.row.act === d.row.act)?.name}
      onOpen={openRowToL2} onAct={punch.chooseAct} onPattern={punch.choosePattern} onImage={p.onImage}
    />
  );
  function openRowToL2(d: Entry) { const l = p.linkOf(d); if (l) p.onOpenL2(l.kind, l.key); }

  const tags = Object.entries(view.filter).map(([k, v]) => {
    const f: Facet | undefined = k.startsWith('@') ? idx.fs.find((x) => x.key === k.slice(1)) : undefined;
    const what = f ? ctx.shortLabels[idx.fs.indexOf(f)] : label(k);
    const value = f ? (v === 'gap' ? 'Incomplete' : label(v)) : fieldText(v, k);
    return (
      <button key={k} type="button" className={c.ftag} onClick={() => punch.removeFilter(k)}>{`${what} \u00B7 ${value}`}<Icon name="close" size={14} /></button>
    );
  });
  const aux = [
    p.margin ? <span key="m">{p.margin}</span> : null,
    idx.refs ? <span key="r" className={c.ref}>{`${idx.refs} Diablo I references \u00B7 Do not ship`}</span> : null,
    ...tags,
    view.pattern ? <button key="p" type="button" className={c.ftag} onClick={() => punch.choosePattern(null)}>Exact pattern <Icon name="close" /></button> : null,
  ].filter(Boolean);
  const total = derived.total;
  const start = derived.page * PAGE_SIZE;
  const range = total > PAGE_SIZE ? `${fmt(start + 1)}\u2013${fmt(start + punch.shown.length)} of ${fmt(total)}` : fmt(total);
  const noun = patterns ? `patterns \u00B7 ${fmt(derived.visible.length)} entries`
    : overview ? (total === 1 ? 'act \u00B7 Select to explore' : 'acts \u00B7 Select to explore')
      : total === 1 ? 'entry' : 'entries';
  const lastPage = start + punch.shown.length >= total;

  return (
    <div className={s.content}>
      {act && (
        <div className={s.actnav}>
          <button type="button" onClick={() => punch.chooseAct(null)}><Icon name="back" />All acts</button>
          <b>{act.name}</b>
          <span className={s.ellipsis}>{act.sub}</span>
        </div>
      )}
      <PunchControls
        tabs={p.tabs} q={view.q} placeholder={p.placeholder} onQuery={punch.setQuery} inputRef={p.searchRef}
        show={view.show} noun={idx.hasActs ? 'records' : 'entries'} incomplete={overview ? idx.gaps : derived.gapsBeforeShow} onShow={punch.setShow}
        filterCount={Object.keys(view.filter).length} onFilters={p.onFilters}
        order={view.order} onOrder={punch.setOrder} mode={view.mode} overview={derived.overview} onMode={punch.setMode}
      />
      {(aux.length > 0 || punch.narrowed) && (
        <div className={c.aux}>
          {aux}
          {punch.narrowed && <button type="button" className={c.reset} onClick={punch.reset}>Reset</button>}
        </div>
      )}
      <Paper compact={view.mini}>
        {total === 0 ? <NoMatch onReset={punch.reset} />
          : overview ? (
            <ActsOverview
              idx={idx} acts={rows} sel={view.sel} describe={(d) => describeEntry(d, ctx)}
              hasMap={linked} onOpenMap={openRowToL2} onAct={punch.chooseAct} onBeat={punch.locate}
            />
          ) : (
            <PunchTable
              idx={idx} ctx={ctx} rows={rows} patterns={patterns ? (punch.shown as [string, Entry[]][]) : null}
              headName={p.collection.kindHint === 'table' ? p.collection.title : 'Entry'} sel={sel} sortedByName={view.order === 'name'}
              filtered={(k) => Boolean(view.filter[`@${k}`])} linked={linked} questMatrix={p.collection.node === 'quests'} mini={view.mini}
              onRow={openRow} onExpand={(d) => punch.toggleSel(d.id)} onPattern={punch.choosePattern} onAlpha={punch.toggleAlpha}
              onLens={p.onLens} onHover={p.onHover} patternName={name} inspector={inspector}
              after={(
                <>
                  {!patterns && lastPage && <PlannedRow c={p.collection} />}
                  {focus && (
                    <>
                      <div className={ins.brief}><b>{`Record \u00B7 ${focus.name}`}</b><span>{rows.length > 1 ? 'Select a row to compare' : 'Coverage evidence'}</span></div>
                      {inspector(focus)}
                    </>
                  )}
                </>
              )}
            />
          )}
        <Paging
          range={range} noun={noun} hiddenComplete={!patterns && !overview ? derived.hiddenComplete : 0} onShowAll={punch.showAll}
          legend={legend} page={derived.page} pages={derived.pages} onPage={punch.setPage} mini={view.mini} onDensity={punch.toggleDensity}
        />
      </Paper>
    </div>
  );
}
