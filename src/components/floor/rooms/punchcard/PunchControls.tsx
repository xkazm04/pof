/**
 * The Punchcard's controls bar (the prototype's `room.js` `content` tools, `viewTabs`, `catalog.js` `local`): the
 * Quests / Dialogue view tabs where a room has a merged view, the room search (F), the coverage select (libraries
 * default to Incomplete), Filters, sort, and Entries / Patterns.
 */
import type { Ref } from 'react';
import { fmt } from '../model/text';
import type { Mode, Order, Show } from '../model/view';
import { Icon } from '../parts/Icon';
import c from './controls.module.css';

export interface ViewTabs {
  active: 'records' | 'lines';
  records: number;
  lines: number;
  onSwitch: (to: 'records' | 'lines') => void;
}

export function RoomSearch({ value, placeholder, onChange, inputRef }: { value: string; placeholder: string; onChange: (q: string) => void; inputRef?: Ref<HTMLInputElement> }) {
  return (
    <div className={c.local}>
      <Icon name="search" size={18} />
      <input
        ref={inputRef}
        type="search"
        autoComplete="off"
        spellCheck={false}
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        data-role="l1-search"
        data-room-search=""
        onChange={(e) => onChange(e.target.value)}
      />
      {value ? (
        <button type="button" className={c.clearq} aria-label="Clear search" onClick={() => onChange('')}><Icon name="close" /></button>
      ) : <kbd className={c.kbd}>F</kbd>}
    </div>
  );
}

export function Tabs({ tabs }: { tabs: ViewTabs }) {
  return (
    <div className={`${c.modes} ${c.viewtabs}`} role="group" aria-label="Quest records">
      <button type="button" aria-pressed={tabs.active === 'records'} onClick={() => tabs.onSwitch('records')}>
        <Icon name="book" size={15} />Quests &amp; beats <span>{tabs.records}</span>
      </button>
      <button type="button" aria-pressed={tabs.active === 'lines'} onClick={() => tabs.onSwitch('lines')}>
        <Icon name="list" size={15} />Dialogue lines <span>{tabs.lines}</span>
      </button>
    </div>
  );
}

export interface PunchControlsProps {
  tabs: ViewTabs | null;
  q: string;
  placeholder: string;
  onQuery: (q: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  show: Show;
  /** Story rooms say "records"; the Incomplete option counts the entries narrowed so far. */
  noun: 'records' | 'entries';
  incomplete: number;
  onShow: (s: Show) => void;
  filterCount: number;
  onFilters: () => void;
  order: Order;
  onOrder: (o: Order) => void;
  mode: Mode;
  /** Story overview: the Entries mode reads "Acts". */
  overview: boolean;
  onMode: (m: Mode) => void;
}

const ORDERS: readonly (readonly [Order, string])[] = [['source', 'Source order'], ['name', 'Name A\u2013Z'], ['work', 'Most gaps'], ['least', 'Fewest gaps']];

export function PunchControls(p: PunchControlsProps) {
  return (
    <div className={c.controls}>
      {p.tabs && <Tabs tabs={p.tabs} />}
      <RoomSearch value={p.q} placeholder={p.placeholder} onChange={p.onQuery} inputRef={p.inputRef} />
      <select className={c.select} aria-label="Coverage" value={p.show} onChange={(e) => p.onShow(e.target.value as Show)}>
        <option value="all">{`All ${p.noun}`}</option>
        <option value="gaps">{`Incomplete \u00B7 ${fmt(p.incomplete)}`}</option>
        <option value="clear">No measured gaps</option>
        <option value="unknown">Has unknowns</option>
      </select>
      <button type="button" className={c.quiet} onClick={p.onFilters}>
        <Icon name="filter" />Filters{p.filterCount ? ` \u00B7 ${p.filterCount}` : ''}
      </button>
      <select className={c.select} aria-label="Sort entries" value={p.order} onChange={(e) => p.onOrder(e.target.value as Order)}>
        {ORDERS.map(([k, l]) => <option key={k} value={k}>{k === 'source' && p.q ? 'Relevance' : l}</option>)}
      </select>
      <div className={c.modes}>
        <button type="button" aria-pressed={p.mode === 'entries'} onClick={() => p.onMode('entries')}><Icon name="list" />{p.overview ? 'Acts' : 'Entries'}</button>
        <button type="button" aria-pressed={p.mode === 'patterns'} onClick={() => p.onMode('patterns')}><Icon name="layers" />Patterns</button>
      </div>
    </div>
  );
}
