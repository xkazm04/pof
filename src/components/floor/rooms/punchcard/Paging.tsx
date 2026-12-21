/**
 * The table's paper and its footer (the prototype's `room.js` paging footer, `catalog.js` `pager`, `nothing`): the
 * count in words, "N complete hidden · Show all" when the Incomplete default hides finished rows, the legend, the
 * pager (40 per page) and the density switch.
 */
import type { ReactNode } from 'react';
import type { CoverageState } from '@/lib/floor/states';
import { fmt } from '../model/text';
import { Icon } from '../parts/Icon';
import { StateKey } from '../parts/StateMark';
import c from './controls.module.css';
import s from './paging.module.css';

export function Paper({ compact, children }: { compact?: boolean; children: ReactNode }) {
  return <section className={compact ? `${s.paper} ${s.compact}` : s.paper}>{children}</section>;
}

export function NoMatch({ onReset }: { onReset: () => void }) {
  return (
    <div className={s.noMatch}>
      <Icon name="search" size={32} />
      <b>No matching entries</b>
      <button type="button" className={c.quiet} onClick={onReset}>Reset view</button>
    </div>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages < 2) return null;
  return (
    <div className={s.pager}>
      <button type="button" className={c.square} aria-label="Previous page" disabled={page === 0} onClick={() => onPage(page - 1)}><Icon name="left" /></button>
      <label>
        Page
        <select className={c.select} aria-label="Page number" value={page} onChange={(e) => onPage(Number(e.target.value))}>
          {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
        </select>
        {`of ${pages}`}
      </label>
      <button type="button" className={c.square} aria-label="Next page" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}><Icon name="right" /></button>
    </div>
  );
}

export interface PagingProps {
  /** The status words: "<b>1–40 of 650</b> entries". */
  range: string;
  noun: string;
  hiddenComplete: number;
  onShowAll: () => void;
  legend: readonly CoverageState[];
  page: number;
  pages: number;
  onPage: (p: number) => void;
  mini: boolean;
  onDensity: () => void;
}

export function Paging(p: PagingProps) {
  return (
    <footer className={s.paging} data-role="l1-pager">
      <span role="status"><b>{p.range}</b>{` ${p.noun}`}</span>
      {p.hiddenComplete > 0 && (
        <button type="button" className={s.hiddenDone} onClick={p.onShowAll}>{`${fmt(p.hiddenComplete)} complete hidden \u00B7 Show all`}</button>
      )}
      <StateKey states={p.legend} className={s.legend} />
      <Pager page={p.page} pages={p.pages} onPage={p.onPage} />
      <button type="button" className={`${c.square} ${s.density}`} aria-label="Toggle row density" title="Toggle row density" onClick={p.onDensity}>
        <Icon name={p.mini ? 'expand' : 'list'} />
      </button>
    </footer>
  );
}
