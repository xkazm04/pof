/**
 * The Punchcard's one control line: the Quests / Dialogue view tabs where a room has a merged view, the room search
 * (F), the coverage choice as counted segments (a choice that would keep everything or nothing is not offered), the
 * filters, the sort, and the presentations this room has.
 */
import type { ReactNode, Ref } from 'react';
import { fmt } from '../model/text';
import type { Mode, Order, Show } from '../model/view';
import { Icon, type IconName } from '../parts/Icon';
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
      <Icon name="search" size={17} />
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

const SHOWS: readonly (readonly [Exclude<Show, 'all'>, string, string])[] = [
  ['gaps', 'Incomplete', 'A measured column is missing or partial'],
  ['clear', 'Complete', 'Everything measured is done'],
  ['reported', 'Reported done', 'Finished by its writer\u2019s word, and not proven'],
  ['unknown', 'Unknown', 'No gap found, but at least one state is not known'],
];

/** All, then every coverage choice that tells the records apart. */
export function ShowSegments({ show, counts, onShow }: { show: Show; counts: Readonly<Record<Show, number>>; onShow: (s: Show) => void }) {
  const offered = SHOWS.filter(([k]) => k === show || (counts[k] > 0 && counts[k] < counts.all));
  if (!offered.length) return null;
  return (
    <div className={c.segments} role="group" aria-label="Coverage" data-role="l1-show">
      <button type="button" aria-pressed={show === 'all'} onClick={() => onShow('all')}>All <span>{fmt(counts.all)}</span></button>
      {offered.map(([k, word, hint]) => (
        <button key={k} type="button" aria-pressed={show === k} data-show={k} data-hint={hint} onClick={() => onShow(k)}>{word} <span>{fmt(counts[k])}</span></button>
      ))}
    </div>
  );
}

const MODES: Readonly<Record<Mode, readonly [IconName, string]>> = {
  acts: ['book', 'Acts'], cards: ['cards', 'Cards'], pictures: ['grid', 'Pictures'], entries: ['list', 'Table'], patterns: ['layers', 'Patterns'],
};

export function ModeSwitch({ modes, mode, story, onMode }: { modes: readonly Mode[]; mode: Mode; story: boolean; onMode: (m: Mode) => void }) {
  if (modes.length < 2) return null;
  return (
    <div className={c.modes} role="group" aria-label="Show as" data-role="l1-modes">
      {modes.map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} data-mode={m} onClick={() => onMode(m)}>
          <Icon name={MODES[m][0]} size={15} />{story && m === 'entries' ? 'Beats' : MODES[m][1]}
        </button>
      ))}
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
  counts: Readonly<Record<Show, number>>;
  onShow: (s: Show) => void;
  filterCount: number;
  onFilters: () => void;
  order: Order;
  /** The sort a column heading set, as words (the select shows it beside its own choices). */
  columnOrder: string | null;
  onOrder: (o: Order) => void;
  modes: readonly Mode[];
  mode: Mode;
  story: boolean;
  onMode: (m: Mode) => void;
  /** The hand-over button. */
  hand?: ReactNode;
}

const ORDERS: readonly (readonly [Order, string])[] = [['source', 'Source order'], ['name', 'Name A\u2013Z'], ['-name', 'Name Z\u2013A'], ['work', 'Most gaps'], ['least', 'Fewest gaps']];

export function PunchControls(p: PunchControlsProps) {
  return (
    <div className={c.controls} data-role="l1-controls">
      {p.tabs && <Tabs tabs={p.tabs} />}
      <RoomSearch value={p.q} placeholder={p.placeholder} onChange={p.onQuery} inputRef={p.inputRef} />
      {p.mode !== 'acts' && <ShowSegments show={p.show} counts={p.counts} onShow={p.onShow} />}
      <button type="button" className={c.quiet} onClick={p.onFilters}>
        <Icon name="filter" size={15} />Filters{p.filterCount ? ` \u00B7 ${p.filterCount}` : ''}
      </button>
      {p.mode !== 'acts' && p.mode !== 'patterns' && (
        <select className={c.select} aria-label="Sort entries" value={p.order} onChange={(e) => p.onOrder(e.target.value)}>
          {ORDERS.map(([k, l]) => <option key={k} value={k}>{k === 'source' && p.q ? 'Relevance' : l}</option>)}
          {p.columnOrder && <option value={p.order}>{p.columnOrder}</option>}
        </select>
      )}
      {p.hand}
      <ModeSwitch modes={p.modes} mode={p.mode} story={p.story} onMode={p.onMode} />
    </div>
  );
}
