/** The Stripboard's tool bar: search (F), what to show (with counts), the order, and Next hole (N). */
import type { Ref } from 'react';
import type { Show } from './model';
import { Icon } from './Icon';
import s from './LoreBoard.module.css';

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
  /** `n / total` after the first step, else nothing. */
  holeAt: string;
}

const SHOWS: readonly { k: Show; label: string; hint?: string }[] = [
  { k: 'all', label: 'All' },
  { k: 'holes', label: 'With holes', hint: 'Rows with a missing or started facet, or a payoff without a scene' },
  { k: 'missing', label: 'Missing' },
  { k: 'unknown', label: 'Unknown', hint: 'Rows with a facet nothing measures (no document has a slot for it). Never counted as missing.' },
];

export function LoreTools({ q, onQ, onSubmit, inputRef, show, counts, onShow, ord, sorted, onOrd, onNext, holeAt }: LoreToolsProps) {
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
          <button key={k} type="button" data-show={k} aria-pressed={show === k} title={hint} onClick={() => onShow(k)}>
            {label} <b>{counts[k]}</b>
          </button>
        ))}
      </div>
      <div className={s['lx-seg']} role="group" aria-label="Order rows">
        <button type="button" data-ord="story" aria-pressed={ord === 'story' && !sorted} onClick={() => onOrd('story')}>Story order</button>
        <button type="button" data-ord="holes" aria-pressed={ord === 'holes' && !sorted} onClick={() => onOrd('holes')}>Most holes</button>
      </div>
      <button type="button" className={s['lx-next']} data-next="" title="Step through every measured hole: a missing facet, a missing event or a payoff with no event"
        onClick={(e) => onNext(e.shiftKey ? -1 : 1)}>
        Next hole <kbd>N</kbd><span>{holeAt}</span>
      </button>
    </div>
  );
}
