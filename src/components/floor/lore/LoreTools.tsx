/** The Stripboard's tool bar: search (F), what to show (with counts), the order, and the walk over what is missing (N). */
import type { Ref } from 'react';
import type { Show } from '@/lib/floor/lore/model';
import { Icon } from './Icon';
import { plural } from '@/lib/floor/lore/words';
import s from './LoreBoard.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

export interface LoreToolsProps {
  q: string;
  onQ: (q: string) => void;
  onSubmit: () => void;
  inputRef: Ref<HTMLInputElement>;
  show: Show;
  counts: Readonly<Record<Show, number>>;
  onShow: (show: Show) => void;
  ord: 'story' | 'holes';
  sorted: boolean;
  onOrd: (ord: 'story' | 'holes') => void;
  onNext: (dir: 1 | -1) => void;
  /** What the walk visits: the missing cells of the rows in view and the missing events; `at` is where it stands (0: not started). */
  cells: number;
  events: number;
  at: number;
}

const SHOWS: readonly { k: Show; label: string; hint?: string }[] = [
  { k: 'all', label: 'All' },
  { k: 'holes', label: 'Unfinished', hint: 'Rows with something missing or only started' },
  { k: 'missing', label: 'Missing', hint: 'Rows with something stated as missing, or a payoff nothing outlines' },
  { k: 'unknown', label: 'Unknown', hint: 'Rows with something no document has a place for. Never counted as missing.' },
];

export function LoreTools({ q, onQ, onSubmit, inputRef, show, counts, onShow, ord, sorted, onOrd, onNext, cells, events, at }: LoreToolsProps) {
  const total = cells + events;
  const what = [cells ? plural(cells, 'detail') : '', events ? plural(events, 'event') : ''].filter(Boolean).join(', ');
  return (
    <div className={s['lx-tools']}>
      <form className={s['lx-search']} role="search" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        <Icon name="search" size={16} />
        <input ref={inputRef} type="search" autoComplete="off" spellCheck={false} placeholder="Name or event" aria-label="Filter rows by name, highlight events by words"
          value={q} onChange={(e) => onQ(e.target.value)} />
        <kbd>F</kbd>
      </form>
      <div className={s['lx-seg']} role="group" aria-label="Show rows">
        {SHOWS.map(({ k, label, hint }) => (
          <Tooltip key={k} content={hint} multiline>
          <button type="button" data-show={k} aria-pressed={show === k} onClick={() => onShow(k)}>
            {label} <b>{counts[k]}{k === 'all' ? ' rows' : ''}</b>
          </button>
          </Tooltip>
        ))}
      </div>
      <div className={s['lx-seg']} role="group" aria-label="Order rows">
        <button type="button" data-ord="story" aria-pressed={ord === 'story' && !sorted} onClick={() => onOrd('story')}>Story order</button>
        <Tooltip content="Rows with the most missing and started details first" multiline><button type="button" data-ord="holes" aria-pressed={ord === 'holes' && !sorted} onClick={() => onOrd('holes')}>Least finished</button></Tooltip>
      </div>
      <Tooltip content="Walk the missing events and the missing details of the rows in view (Shift goes back)" multiline>
      <button type="button" className={s['lx-next']} data-next="" disabled={!total} onClick={(e) => onNext(e.shiftKey ? -1 : 1)}>
        <i className={`${s.k} ${s['f-missing']}`} aria-hidden="true" />Next missing <span>{at ? `${at} of ${total}` : what || 'none'}</span><kbd>N</kbd>
      </button>
      </Tooltip>
    </div>
  );
}
