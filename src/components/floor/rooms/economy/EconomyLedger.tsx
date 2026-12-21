'use client';

/**
 * The economy room's dense ledger (the prototype's `room.js` `ledger`; owner: "L1 needs to be always dense space
 * efficient table with items. Leaving any descriptive metadata and detail into L2"): #, item, kind, state, value or
 * decision, source, and the Open cue; a value no source states reads "Not stated", never 0. Kind chips narrow it;
 * every row opens its L2 page.
 */
import { useDeferredValue, useMemo, useState, type Ref } from 'react';
import { ECONOMY_KIND, normalizeState, type CoverageState, type EconomyKind } from '@/lib/floor/states';
import type { FloorL1 } from '@/lib/floor/types';
import { ledgerItems, type LedgerItem } from '../model/story';
import { fmt, groupBy, norm, pad2 } from '../model/text';
import { cssVars } from '../parts/cssVars';
import { Icon } from '../parts/Icon';
import { StateDot, StateKey, StateWord } from '../parts/StateMark';
import { NoMatch, Paper } from '../punchcard/Paging';
import { RoomSearch } from '../punchcard/PunchControls';
import c from '../punchcard/controls.module.css';
import pg from '../punchcard/paging.module.css';
import s from './ledger.module.css';

const TEMPLATE = '46px minmax(200px,1.35fr) 124px 124px minmax(250px,2.6fr) minmax(170px,1.15fr) 76px';
const KIND_PLURAL: Readonly<Record<EconomyKind, string>> = { decision: 'Decisions', currency: 'Currencies', source: 'Sources', sink: 'Sinks', converter: 'Converters', flow: 'Flows' };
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
}

export function EconomyLedger({ collection, onOpen, searchRef, q, onQuery }: EconomyLedgerProps) {
  const all = useMemo(() => ledgerItems(collection), [collection]);
  const hay = useMemo(() => new Map(all.map((x) => [x, haystack(x)])), [all]);
  const [kind, setKind] = useState<EconomyKind | ''>('');
  const query = norm(useDeferredValue(q));
  const list = all.filter((x) => (!kind || x.item.kind === kind) && (!query || (hay.get(x) ?? '').includes(query)));
  const chips = groupBy(all, (x) => x.item.kind).map(([k, arr]) => ({ k, n: arr.length, word: arr.length > 1 ? KIND_PLURAL[k] : ECONOMY_KIND[k].word }));
  const states: CoverageState[] = [...new Set(all.map((x) => normalizeState(x.item.state)))];
  const note = (collection.derivedNote ?? collection.note ?? '').split(/(?<=\.) /)[0];
  return (
    <div className={s.content}>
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
          <div className={s.scroll}>
            <div className={s.ledger} style={cssVars({ '--template': TEMPLATE })}>
              <div className={`${s.line} ${s.headings}`} data-role="l1-table-head">
                <span className={s.hn}>#</span><span>Item</span><span>Kind</span><span>State</span><span>Value or decision</span><span>Source</span><span />
              </div>
              {list.map((x, i) => <LedgerRow key={x.item.key} x={x} n={all.indexOf(x) + 1} zebra={i % 2 === 1} onOpen={onOpen} />)}
            </div>
          </div>
        ) : <NoMatch onReset={() => { onQuery(''); setKind(''); }} />}
        <footer className={pg.paging} data-role="l1-pager">
          <span role="status"><b>{fmt(list.length)}</b>{` ${list.length === 1 ? 'item' : 'items'}${list.length < all.length ? ` of ${fmt(all.length)}` : ''}`}</span>
          <StateKey states={states} className={pg.legend} />
          <span className={s.foot}>Values only where a source states one</span>
        </footer>
      </Paper>
    </div>
  );
}

function LedgerRow({ x, n, zebra, onOpen }: { x: LedgerItem; n: number; zebra: boolean; onOpen: (key: string) => void }) {
  const it = x.item;
  const tip = [it.name, it.kind === 'decision' ? it.question : str(x.row?.quote) ? `\u201C${str(x.row?.quote)}\u201D` : '', it.source].filter(Boolean).join('\n');
  return (
    <button
      type="button"
      className={`${s.line} ${s.row}`}
      data-kind={it.kind}
      data-zebra={zebra ? '' : undefined}
      data-role="l1-dense-ledger-row"
      data-hint={tip}
      onClick={() => onOpen(it.key)}
    >
      <span className={s.indexn}>{pad2(n)}</span>
      <span className={s.idCell}><b>{it.name}</b><small>{x.sub}</small></span>
      <span className={s.cell}><span className={s.kindtag} data-kind={it.kind}><i aria-hidden="true">{ECONOMY_KIND[it.kind].glyph}</i>{ECONOMY_KIND[it.kind].word}</span></span>
      <span className={s.cell}><StateWord raw={it.state} /></span>
      <span className={s.cell}>
        {it.kind === 'decision' ? <span className={s.dec}>{it.value}</span>
          : it.value !== undefined ? <b className={s.val}>{it.value}</b>
            : <span className={s.none}><StateDot state="unknown" />Not stated</span>}
      </span>
      <span className={`${s.cell} ${s.src}`}><code>{x.src}</code></span>
      <span className={s.openCue} data-role="l1-open-cue">Open<Icon name="right" size={12} /></span>
    </button>
  );
}
