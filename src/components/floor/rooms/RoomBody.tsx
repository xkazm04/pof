'use client';

/**
 * One room's workspace: the mast (symbol, eyebrow, title, figures, Source, and the coverage strip or the room's
 * summary), then the body the collection calls for: the Punchcard, the economy ledger, or an info report; the sheets;
 * the room's keys. Keyed by room and view by the page, so a room switch starts from the room's own view.
 */
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import type { FloorL1, FloorL2Index } from '@/lib/floor/types';
import { COVERAGE_STATE, normalizeState } from '@/lib/floor/states';
import { floorHref } from '@/lib/floor/url';
import type { RoomSummary } from '../plan/summary';
import { indexRoom, type Entry } from './model/catalog';
import { economyKpis, extraColumns, ledgerItems } from './model/story';
import { groupBy, shortFacet } from './model/text';
import { CoverageStrip, type StripHandle } from './mast/CoverageStrip';
import { DecisionMarker, Figures, MastKpis, RoomMast } from './mast/RoomMast';
import { EconomyLedger } from './economy/EconomyLedger';
import { decisionsOf, leadFirst } from './report/decisionModel';
import { ReportView } from './report/ReportView';
import { Punchcard } from './punchcard/Punchcard';
import { COLUMN_SPECS } from './punchcard/StoryCells';
import type { RowCtx } from './punchcard/PunchRow';
import type { ViewTabs } from './punchcard/PunchControls';
import { usePunchView } from './punchcard/usePunchView';
import { FilterSheet, ImageSheet, LensSheet, SourcesSheet } from './sheets/RoomSheets';
import { StatePill } from './parts/StateMark';
import type { HintApi } from './parts/useHint';
import { eyebrowOf, figuresOf, marginOf, sourceLabelOf, UNMEASURED } from './roomFacts';
import { useRoomKeys } from './useRoomKeys';
import s from './room.module.css';

type SheetState = { kind: 'sources' } | { kind: 'lens'; facet: number } | { kind: 'filters' } | { kind: 'image'; d: Entry } | null;

export interface RoomBodyProps {
  rootRef: RefObject<HTMLElement | null>;
  gameId: string;
  gameTitle: string;
  room: string;
  home: FloorL1;
  dialogue: FloorL1 | null;
  voice: FloorL1 | null;
  view: 'records' | 'lines';
  onView: (v: 'records' | 'lines') => void;
  index: FloorL2Index;
  sum: RoomSummary | null;
  wing: string;
  group: string | null;
  symbol: { src: string; fallback?: string } | null;
  hint: HintApi;
  /** `w`: the width it is drawn at, so a thumbnail is not a full sheet. */
  mediaUrl: (path: string, w?: number) => string;
  onOpen: (kind: string, key: string) => void;
  /** The reader rests on a row that opens this record (null: moved on). */
  onIntent?: (to: { kind: string; key: string } | null) => void;
  onBack: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}

export function RoomBody(p: RoomBodyProps) {
  const lines = p.view === 'lines' && p.dialogue !== null;
  const shown = lines && p.dialogue ? p.dialogue : p.home;
  const idx = useMemo(() => indexRoom(shown), [shown]);
  const rich = shown.rows.length > 0 && idx.fs.length > 0;
  const ledger = Boolean(shown.economy?.length);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [q, setQ] = useState('');
  const [info, setInfo] = useState('all');
  const strip = useRef<StripHandle>(null);
  const search = useRef<HTMLInputElement>(null);
  const shortLabels = useMemo(() => idx.fs.map(shortFacet), [idx]);
  const unmeasured = p.sum !== null && UNMEASURED.has(p.sum.state);
  const node = lines ? (p.dialogue?.node ?? p.room) : p.room;
  const punch = usePunchView(idx, lines ? 'table' : shown.kindHint, node, lines);

  const { index, gameId, room, mediaUrl, onIntent } = p;
  const linkOf = useCallback((d: Entry) => index[node]?.[d.id]?.[0] ?? null, [index, node]);
  const hrefOf = useCallback((d: Entry) => {
    const l = linkOf(d);
    return l ? floorHref({ gameId, at: { layer: 'item', room, ...l } }) : null;
  }, [linkOf, gameId, room]);
  const ctx: RowCtx = useMemo(() => {
    const cols = lines ? [] : extraColumns(shown, p.dialogue !== null).map((k) => COLUMN_SPECS[k]);
    return {
      fs: idx.fs, measured: idx.measured, shortLabels, steps: idx.steps, pre: cols.filter((c) => c.before), post: cols.filter((c) => !c.before),
      cols: idx.fs.map((_, i) => i).filter((i) => idx.measured[i]),
      chain: node === 'quests' ? shown.rows.reduce((n, r) => Math.max(n, Array.isArray(r.steps) ? r.steps.length : 0), 0) : 0,
      story: { dialogue: p.dialogue, voice: p.voice },
      library: shown.kindHint === 'library', storyRoom: idx.hasActs || node === 'quests', questRoom: node === 'quests',
      imageUrl: mediaUrl, hrefOf,
    };
  }, [lines, shown, p.dialogue, p.voice, idx, shortLabels, node, mediaUrl, hrefOf]);

  const query = rich ? punch.view.q : q;
  useRoomKeys({
    root: p.rootRef, strip, search, sheetOpen: sheet !== null, closeSheet: () => setSheet(null),
    query: () => query, clearQuery: () => (rich ? punch.setQuery('') : setQ('')),
    back: p.onBack, prev: p.onPrev, next: p.onNext,
  });

  const tabs: ViewTabs | null = p.dialogue && p.home.node === 'quests' ? {
    active: lines ? 'lines' : 'records', records: p.home.rows.length, lines: p.dialogue.rows.length, onSwitch: p.onView,
  } : null;
  const figures = figuresOf({ home: p.home, shown, idx, dialogue: p.dialogue, voice: p.voice, lines, sum: p.sum });
  const describe = useCallback((d: Entry) => shortLabels.map((l, i) => `${l} \u00B7 ${COVERAGE_STATE[normalizeState(d.states[i])].word}`).join('\n'), [shortLabels]);
  const { locate: onLocate, setFilters, view } = punch;
  const cards = view.mode === 'cards';
  /** The next gap's rows: filtered to them; among a handful of cards the first one is simply marked. */
  const onGap = useCallback((facet: number, state: 'missing' | 'partial', first: Entry) => {
    if (cards) onLocate(first);
    else setFilters({ [`@${idx.fs[facet].key}`]: state });
  }, [cards, onLocate, setFilters, idx]);
  const onHover = useCallback((d: Entry | null, pattern: boolean) => {
    strip.current?.indicate(d, pattern);
    onIntent?.(d && !pattern ? linkOf(d) : null);
  }, [linkOf, onIntent]);
  const onLens = useCallback((i: number) => setSheet({ kind: 'lens', facet: i }), []);

  let side;
  if (rich) side = <CoverageStrip ref={strip} index={idx} shortLabels={shortLabels} hint={p.hint} onLens={onLens} onLocate={onLocate} onGap={onGap} describe={describe} />;
  else if (ledger) side = <MastKpis items={economyKpis(ledgerItems(shown)).map((k, i) => ({ key: String(i), n: k.value, of: k.of, label: k.label }))} />;
  else if (unmeasured) side = <DecisionMarker text={leadFirst(shown.node, decisionsOf(shown))[0]?.question ?? 'Nothing measures this room yet.'} />;
  else if (shown.cards?.length) {
    const groups = groupBy(shown.cards, (c) => c.state).sort((x, y) => Number(y[0] === 'misses') - Number(x[0] === 'misses'));
    side = <MastKpis items={groups.map(([st, list]) => ({ key: st, n: String(list.length), label: <StatePill raw={st} /> }))} onPick={(st) => setInfo((v) => (v === st ? 'all' : st))} />;
  } else if (shown.node !== 'llm-cost') {
    // The spend room draws its own figures, formatted; the mast does not repeat them.
    side = <MastKpis items={(shown.facts ?? []).slice(0, 3).map((f, i) => ({ key: `f${i}`, n: f.value === undefined ? '?' : String(f.value), label: f.label }))} />;
  }

  return (
    <div className={s.workspace} data-wing={p.group ?? undefined}>
      <RoomMast
        group={p.group} eyebrow={eyebrowOf(shown, p.sum, p.wing)} title={p.sum?.label ?? p.home.title}
        symbol={p.symbol} figures={<Figures items={figures} />}
        sourceLabel={sourceLabelOf(shown, p.sum)} onSource={() => setSheet({ kind: 'sources' })} side={side} report={!rich}
      />
      {ledger ? <EconomyLedger collection={shown} onOpen={(key) => p.onOpen('economy', key)} searchRef={search} q={q} onQuery={setQ} />
        : !rich ? <ReportView collection={shown} unmeasured={unmeasured} info={info} onInfo={setInfo} q={q} onQuery={setQ} searchRef={search} />
          : (
            <Punchcard
              idx={idx} collection={shown} punch={punch} ctx={ctx} tabs={tabs} margin={marginOf(shown, p.sum)}
              placeholder={idx.hasActs ? 'Search acts, beats & quests' : lines ? 'Search lines & speakers' : `Search ${shown.title.toLowerCase()}`}
              searchRef={search} linkOf={linkOf} onOpenL2={p.onOpen} onLens={onLens} onFilters={() => setSheet({ kind: 'filters' })}
              onImage={(d) => setSheet({ kind: 'image', d })} onHover={onHover}
            />
          )}
      {sheet?.kind === 'sources' && (
        <SourcesSheet title={shown.title} gameTitle={p.gameTitle} note={marginOf(shown, p.sum) || (p.sum?.honest.word ?? '')} collection={shown} idx={rich ? idx : null} areaSource={p.sum?.source} onClose={() => setSheet(null)} />
      )}
      {sheet?.kind === 'lens' && (
        <LensSheet idx={idx} facet={sheet.facet} active={punch.view.filter} onClose={() => setSheet(null)}
          onPick={(v) => { const k = `@${idx.fs[sheet.facet].key}`; const f = { ...punch.view.filter }; if (v) f[k] = v; else delete f[k]; punch.setFilters(f); setSheet(null); }} />
      )}
      {sheet?.kind === 'filters' && <FilterSheet idx={idx} title={shown.title} active={punch.view.filter} onApply={(f) => { punch.setFilters(f); setSheet(null); }} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'image' && <ImageSheet d={sheet.d} src={p.mediaUrl(String(sheet.d.row.image))} onClose={() => setSheet(null)} />}
    </div>
  );
}

