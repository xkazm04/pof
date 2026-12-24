'use client';

/**
 * The economy room's dense ledger (the prototype's `room.js` `ledger`; owner: "L1 needs to be always dense space
 * efficient table with items. Leaving any descriptive metadata and detail into L2"): #, item, kind, state, value or
 * decision, and the one cue every room's rows carry (sources live on the record); a value no source states reads "Not stated", never 0. Kind chips narrow it;
 * every row opens its L2 page.
 */
import { useDeferredValue, useMemo, useRef, useState, type Ref } from 'react';
import { ECONOMY_KIND, normalizeState, type CoverageState, type EconomyKind } from '@/lib/floor/states';
import { rowWords } from '@/lib/floor/model/l2/codeText';
import { parseRuling } from '@/lib/floor/model/l2/dimensionRuling';
import type { FloorL1 } from '@/lib/floor/types';
import { navigate } from '../../shell/route';
import { floorHref } from '@/lib/floor/url';
import { ledgerItems, type LedgerItem } from '../model/story';
import { cap, fmt, groupBy, norm, pad2 } from '../model/text';
import { cssVars } from '../parts/cssVars';
import { Icon } from '../parts/Icon';
import { StateDot, StateKey, StatePill, StateWord } from '../parts/StateMark';
import { NoMatch, Paper } from '../punchcard/Paging';
import { RecordLink } from '../punchcard/PunchRow';
import { RoomSearch } from '../punchcard/PunchControls';
import { decisionsOf, leadFirst } from '../report/decisionModel';
import { DecisionSheets, NotMeasured, Tally } from '../report/DecisionViews';
import { roomPurpose } from '../report/roomPurpose';
import { showFocused, useInfoList } from '../report/useInfoList';
import few from '../report/decisions.module.css';
import c from '../punchcard/controls.module.css';
import pg from '../punchcard/paging.module.css';
import s from './ledger.module.css';

const TEMPLATE = '46px minmax(210px,1.2fr) 118px 118px minmax(320px,3fr) 40px';
const FLOW_TEMPLATE = '46px minmax(200px,2fr) 124px minmax(110px,1fr) minmax(136px,1fr) repeat(3, minmax(86px,.8fr)) 40px';
/** The simulator's inputs, in its own terms. */
const FLOW_COLUMNS: readonly (readonly [string, string])[] = [['baseAmount', 'Gold each time'], ['perHour', 'Times per hour'], ['levelScaling', 'Gold added per level'], ['minLevel', 'From level']];
const KIND_PLURAL: Readonly<Record<EconomyKind, string>> = { decision: 'Decisions', currency: 'Currencies', source: 'Sources', sink: 'Sinks', converter: 'Converters', flow: 'Flows' };
const isKind = (v: string): v is EconomyKind => Object.hasOwn(ECONOMY_KIND, v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function haystack(x: LedgerItem): string {
  const r = x.row;
  return norm([x.item.name, x.item.kind, x.item.value, x.src, str(r?.quote), x.item.question, str(r?.mode), str(r?.category), x.item.decision].join(' '));
}

export interface EconomyLedgerProps {
  collection: FloorL1;
  onOpen: (key: string) => void;
  searchRef?: Ref<HTMLInputElement>;
  q: string;
  onQuery: (q: string) => void;
  /** The failed checks of each decision, by key. */
  failing?: ReadonlyMap<string, readonly string[]>;
}

export function EconomyLedger({ collection, onOpen, searchRef, q, onQuery, failing }: EconomyLedgerProps) {
  const all = useMemo(() => ledgerItems(collection), [collection]);
  const hay = useMemo(() => new Map(all.map((x) => [x, haystack(x)])), [all]);
  const [kind, setKind] = useState<EconomyKind | ''>('');
  const root = useRef<HTMLDivElement>(null);
  const leave = useInfoList({ node: 'economy', root, q, onQuery, filterKey: 'kind', filter: kind, onFilter: (v) => setKind(isKind(v) ? v : '') });
  const query = norm(useDeferredValue(q));
  const list = all.filter((x) => (!kind || x.item.kind === kind) && (!query || (hay.get(x) ?? '').includes(query)));
  const chips = groupBy(all, (x) => x.item.kind).map(([k, arr]) => ({ k, n: arr.length, word: arr.length > 1 ? KIND_PLURAL[k] : ECONOMY_KIND[k].word }));
  const states: CoverageState[] = [...new Set(all.filter((x) => x.item.kind !== 'decision').map((x) => normalizeState(x.item.state)))];
  // The simulator's inputs carry their own columns; every flow is unmeasured, so a state column would say one word.
  const flows = all.length > 0 && all.every((x) => typeof x.row?.baseAmount === 'number');
  // One page per decision: a decision row opens the decision, an item row opens the item.
  const open = (x: LedgerItem) => {
    leave(x.item.key);
    if (x.item.kind === 'decision' && x.item.decision) navigate({ layer: 'item', room: 'economy', kind: 'dimension', key: x.item.decision });
    else onOpen(x.item.key);
  };
  const hrefOf = (x: LedgerItem) => floorHref({ gameId: collection.gameId, at: { layer: 'item', room: 'economy', ...(x.item.kind === 'decision' && x.item.decision ? { kind: 'dimension', key: x.item.decision } : { kind: 'economy', key: x.item.key }) } });
  const note = flows ? 'What the economy simulator assumes. Nobody has measured these in play.' : (collection.derivedNote ?? collection.note ?? '').split(/(?<=\.) /)[0];
  // Decisions and nothing else is not a ledger yet: they read in full, beside what the room still lacks.
  const decisions = leadFirst('economy', decisionsOf(collection));
  if (all.length > 0 && decisions.length === all.length) {
    return (
      <div ref={root} className={s.content}>
        <div className={c.controls}><Tally list={decisions} /></div>
        <div className={few.few}><DecisionSheets rows={{ gameId: collection.gameId, room: 'economy', leave, failing }} list={decisions} /><NotMeasured purpose={roomPurpose('economy', collection.title)} /></div>
      </div>
    );
  }
  return (
    <div ref={root} className={s.content}>
      <div className={c.controls}>
        <RoomSearch value={q} placeholder="Search economy items" onChange={onQuery} inputRef={searchRef} />
        <div className={`${c.modes} ${s.kinds}`} role="group" aria-label="Show kind">
          <button type="button" aria-pressed={kind === ''} onClick={() => setKind('')}>All <span>{all.length}</span></button>
          {chips.map((x) => (
            <button key={x.k} type="button" aria-pressed={kind === x.k} onClick={() => setKind(x.k)}>
              <i className={s.kg} aria-hidden="true">{ECONOMY_KIND[x.k].glyph}</i>{x.word} <span>{x.n}</span>
            </button>
          ))}
        </div>
      </div>
      {note && <div className={c.aux}><span className={s.note}><Icon name="info" size={15} />{note}</span></div>}
      <Paper>
        {list.length ? (
          <div className={s.scroll} data-role="l1-scroller" data-count={list.length} onFocus={showFocused}>
            <div className={flows ? `${s.ledger} ${s.sims}` : s.ledger} style={cssVars({ '--template': flows ? FLOW_TEMPLATE : TEMPLATE })}>
              <div className={`${s.line} ${s.headings}`} data-role="l1-table-head">
                <span className={s.hn}>#</span><span>Item</span><span>Kind</span>
                {flows ? <><span>Category</span>{FLOW_COLUMNS.map(([k, l]) => <span key={k} className={s.num}>{l}</span>)}</> : <><span>State</span><span>Value or decision</span></>}
                <span />
              </div>
              {list.map((x, i) => {
                const Row = flows ? FlowRow : LedgerRow;
                return <Row key={x.item.key} x={x} n={all.indexOf(x) + 1} pick={i} href={hrefOf(x)} zebra={i % 2 === 1} onOpen={open} />;
              })}
            </div>
          </div>
        ) : <NoMatch q={q} onClearSearch={() => onQuery('')} filters={kind ? [KIND_PLURAL[kind]] : []} onClearFilters={() => setKind('')} onReset={() => { onQuery(''); setKind(''); }} />}
        <footer className={pg.paging} data-role="l1-pager">
          <span role="status"><b>{fmt(list.length)}</b>{` ${list.length === 1 ? 'item' : 'items'}${list.length < all.length ? ` of ${fmt(all.length)}` : ''}`}</span>
          {!flows && <StateKey states={states} className={pg.legend} />}
          <span className={s.foot}>{flows ? '' : 'A value shows only where a source states one'}</span>
        </footer>
      </Paper>
    </div>
  );
}

interface LedgerRowProps { x: LedgerItem; n: number; pick: number; href: string; zebra: boolean; onOpen: (x: LedgerItem) => void }

function LedgerRow({ x, n, pick, href, zebra, onOpen }: LedgerRowProps) {
  const it = x.item;
  const quote = str(x.row?.quote);
  return (
    <RecordLink href={href} data-pick={pick} data-key={it.key} className={`${s.line} ${s.row}`} data-kind={it.kind} data-zebra={zebra ? '' : undefined} data-role="l1-dense-ledger-row" onOpen={() => onOpen(x)}>
      <span className={s.indexn}>{pad2(n)}</span>
      <span className={s.idCell}><b>{it.name}</b><small>{it.kind === 'decision' ? it.question : cap(x.sub)}</small></span>
      <span className={s.cell}><KindTag kind={it.kind} /></span>
      <span className={s.cell}>{it.kind === 'decision' ? <StatePill raw={it.state} /> : <StateWord raw={it.state} />}</span>
      <span className={s.cell}>
        {it.kind === 'decision' ? <span className={s.dec}>{it.value ? rowWords(parseRuling(it.value).text) : 'Nothing is written yet.'}</span> : (
          <span className={s.stated}>
            {it.value !== undefined ? <b className={s.val}>{it.value}</b> : <span className={s.none}><StateDot state="unknown" />Not stated</span>}
            {it.value === undefined && quote && <span className={s.quote}>{`\u201C${quote.replace(/[;,]$/, '')}\u201D`}</span>}
          </span>
        )}
      </span>
      <OpenCue />
    </RecordLink>
  );
}

const KindTag = ({ kind }: { kind: EconomyKind }) => <span className={s.kindtag} data-kind={kind} data-hint={ECONOMY_KIND[kind].word}><i aria-hidden="true">{ECONOMY_KIND[kind].glyph}</i><span>{ECONOMY_KIND[kind].word}</span></span>;
const OpenCue = () => <span className={s.openCue} data-role="l1-open-cue" aria-hidden="true"><Icon name="right" size={16} /></span>;

/** A simulator's flow: its inputs side by side, so prices and payouts compare down a column. */
function FlowRow({ x, n, pick, href, zebra, onOpen }: LedgerRowProps) {
  const share = x.row?.percentOfBalance;
  // A flow that takes a share of the purse has no fixed amount: its stored 0 is not a price.
  const cell = (k: string) => { const v = x.row?.[k]; return k === 'baseAmount' && typeof share === 'number' ? `${fmt(+(share * 100).toFixed(1))}% of gold held` : typeof v === 'number' ? fmt(v) : 'Not stated'; };
  return (
    <RecordLink href={href} data-pick={pick} data-key={x.item.key} className={`${s.line} ${s.row}`} data-kind={x.item.kind} data-zebra={zebra ? '' : undefined} data-role="l1-dense-ledger-row" onOpen={() => onOpen(x)}>
      <span className={s.indexn}>{pad2(n)}</span>
      <span className={s.idCell}><b>{x.item.name}</b></span>
      <span className={s.cell}><KindTag kind={x.item.kind} /></span>
      <span className={s.cell}>{cap(str(x.row?.category))}</span>
      {FLOW_COLUMNS.map(([k]) => <span key={k} className={`${s.cell} ${s.num}`}>{cell(k)}</span>)}
      <OpenCue />
    </RecordLink>
  );
}
