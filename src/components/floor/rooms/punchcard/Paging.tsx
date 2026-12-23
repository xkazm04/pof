/**
 * The table's paper and its footer: how many rows show of how many, "N complete hidden, show all" when the
 * Incomplete choice hides finished rows, the room's standing notes, and the pager (a page number to type: a select of
 * a thousand pages is no control).
 */
import { useState, type ReactNode } from 'react';
import { reportedCount } from '@/lib/floor/states';
import { fmt } from '../model/text';
import { Icon } from '../parts/Icon';
import c from './controls.module.css';
import s from './paging.module.css';

export function Paper({ children }: { children: ReactNode }) {
  return <section className={s.paper}>{children}</section>;
}

export interface NoMatchProps {
  /** What narrows the list, in words, with the way to undo it; a room that does not say gets the plain reset. */
  q?: string;
  onClearSearch?: () => void;
  filters?: readonly string[];
  onClearFilters?: () => void;
  onReset: () => void;
}

/** Nothing matches: the reader sees which search and which filters did that, and clears the one that is in the way. */
export function NoMatch({ q = '', onClearSearch, filters = [], onClearFilters, onReset }: NoMatchProps) {
  const both = q !== '' && filters.length > 0;
  return (
    <div className={s.noMatch}>
      <Icon name="search" size={28} />
      <b>{q ? `Nothing matches \u201C${q}\u201D${filters.length ? ' with these filters' : ''}` : filters.length ? 'Nothing matches these filters' : 'No matching entries'}</b>
      {filters.length > 0 && <span>{filters.join(' \u00B7 ')}</span>}
      <span className={s.undo}>
        {q && onClearSearch && <button type="button" className={c.quiet} onClick={onClearSearch}>Clear the search</button>}
        {filters.length > 0 && onClearFilters && <button type="button" className={c.quiet} onClick={onClearFilters}>{filters.length === 1 ? 'Clear the filter' : 'Clear the filters'}</button>}
        {(both || (!q && !filters.length)) && <button type="button" className={c.quiet} onClick={onReset}>Show everything</button>}
      </span>
    </div>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  // Typing is a draft until it is committed (Enter or leaving the field): page 12 must not visit page 1 on the way.
  const [draft, setDraft] = useState<string | null>(null);
  if (pages < 2) return null;
  const commit = () => {
    const n = Number(draft);
    if (draft !== null && Number.isInteger(n) && n >= 1) onPage(Math.min(pages, n) - 1);
    setDraft(null);
  };
  return (
    <form className={s.pager} onSubmit={(e) => { e.preventDefault(); commit(); }}>
      <button type="button" className={c.square} aria-label="Previous page" disabled={page === 0} onClick={() => onPage(page - 1)}><Icon name="left" /></button>
      <label>
        Page
        <input className={s.pageNo} inputMode="numeric" aria-label="Page number" value={draft ?? String(page + 1)} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))} onBlur={commit} />
        {`of ${fmt(pages)}`}
      </label>
      <button type="button" className={c.square} aria-label="Next page" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}><Icon name="right" /></button>
    </form>
  );
}

export interface PagingProps {
  /** The status words: "<b>1–100 of 650</b> entries". */
  range: string;
  noun: string;
  hidden: { complete: number; unknown: number; reported?: number };
  onShowAll: () => void;
  /** What the reader should know about the whole room (partial, reference rows). */
  notes: readonly { text: string; hint?: string }[];
  page: number;
  pages: number;
  onPage: (p: number) => void;
}

export function Paging(p: PagingProps) {
  return (
    <footer className={`${s.paging} ${s.slim}`} data-role="l1-pager">
      <span role="status"><b>{p.range}</b>{` ${p.noun}`}</span>
      {p.hidden.complete + p.hidden.unknown + (p.hidden.reported ?? 0) > 0 && (
        <button type="button" className={s.hiddenDone} onClick={p.onShowAll}>
          {`${[p.hidden.complete ? `${fmt(p.hidden.complete)} complete` : '', reportedCount(p.hidden.reported ?? 0), p.hidden.unknown ? `${fmt(p.hidden.unknown)} unknown` : ''].filter(Boolean).join(', ')} hidden \u00B7 Show all`}
        </button>
      )}
      <span className={s.notes}>{p.notes.map((n) => <span key={n.text} data-hint={n.hint ?? n.text} data-hint-clip={n.hint ? undefined : ''}>{n.text}</span>)}</span>
      <Pager page={p.page} pages={p.pages} onPage={p.onPage} />
    </footer>
  );
}
