'use client';

/**
 * The board: acts across (their names stay on top), rows down (their names stay at the left). A row is memoised and
 * learns only which of its own quests stand in a relation to the chosen one, so choosing does not redraw the board.
 */
import { memo, useLayoutEffect, useRef, type FocusEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { passes, count, type Board as Model, type BoardRow, type Filter } from './model';
import { Mark, type Rel } from './Mark';
import s from './Board.module.css';

interface RowProps {
  row: BoardRow;
  /** The columns drawn (one on a phone). */
  cols: readonly number[];
  open: boolean;
  /** `id=rel` pairs of this row's quests, joined: a value, so an unchanged row is skipped. */
  rel: string;
  filter: Filter | null;
  labels: ReadonlyMap<string, string>;
  /** The quests a play-through left a lead on. */
  leads?: ReadonlyMap<string, unknown>;
  /** Each mark with its quest's name beside it. */
  named: boolean;
}

const Row = memo(function Row({ row, cols, open, rel, filter, labels, leads, named }: RowProps) {
  const rels = new Map(rel ? rel.split('\n').map((x) => [x.slice(x.indexOf('=') + 1), x.slice(0, x.indexOf('=')) as Rel]) : []);
  const kind = row.kind, tall = named || undefined;
  // One act on a phone: the row's own number counts every act.
  const here = cols.reduce((n, c) => n + row.cells[c].length, 0);
  const name = (
    <>
      {row.subs && <span aria-hidden="true">{open ? '\u25BE' : '\u25B8'}</span>}
      <span><b>{row.name}</b><small>{here < row.quests.length ? `${here} of ` : ''}{row.note}</small></span>
    </>
  );
  return (
    <>
      {row.subs
        ? <button type="button" className={s.name} data-kind={kind} data-named={tall} data-nav="" data-open={row.key} aria-expanded={open} tabIndex={-1}>{name}</button>
        : <div className={s.name} data-kind={kind} data-named={tall}>{name}</div>}
      {cols.map((c) => (
        <div key={c} className={s.cell} data-kind={kind} data-row={row.key} data-named={tall}>
          {open ? null : row.cells[c].map((q) => <Mark key={q.id} q={q} col={c} label={labels.get(q.id) ?? q.title} rel={rels.get(q.id)} led={leads?.has(q.id)} named={named} dim={!!filter && !passes(q, filter)} />)}
        </div>
      ))}
    </>
  );
});

export interface BoardProps {
  board: Model;
  cols: readonly number[];
  open: ReadonlySet<string>;
  rels: ReadonlyMap<string, Rel>;
  filter: Filter | null;
  labels: ReadonlyMap<string, string>;
  leads?: ReadonlyMap<string, unknown>;
  small: boolean;
  /** Names beside the marks of every row; the storylines of an open place always have them. */
  named: boolean;
  boardRef: RefObject<HTMLDivElement | null>;
  onPick: (id: string) => void;
  onToggle: (key: string) => void;
  onScroll: (top: number, left: number) => void;
  /** The lines of the chosen quest, drawn under the headings. */
  children?: ReactNode;
}

const relKey = (row: BoardRow, rels: ReadonlyMap<string, Rel>): string =>
  (rels.size ? row.quests.flatMap((q) => { const r = rels.get(q.id); return r ? [`${r}=${q.id}`] : []; }).join('\n') : '');

/** The board is one tab stop: the mark focused last, else the chosen one, else the first. */
function keepTabStop(box: HTMLElement, last: { current: Element | null }): void {
  const stop = (last.current?.isConnected ? last.current : null) ?? box.querySelector('[aria-current]') ?? box.querySelector('[data-q]') ?? box.querySelector('[data-nav]');
  for (const el of box.querySelectorAll<HTMLElement>('[data-nav][tabindex="0"]')) if (el !== stop) el.tabIndex = -1;
  if (stop instanceof HTMLElement) stop.tabIndex = 0;
}

export function Board({ board, cols, open, rels, filter, labels, leads, small, named, boardRef, onPick, onToggle, onScroll, children }: BoardProps) {
  const last = useRef<Element | null>(null);
  useLayoutEffect(() => { if (boardRef.current) keepTabStop(boardRef.current, last); });
  const press = (e: MouseEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-q], [data-open]');
    if (el?.dataset.q) onPick(el.dataset.q);
    else if (el?.dataset.open) onToggle(el.dataset.open);
  };
  const focus = (e: FocusEvent) => {
    if (!(e.target as Element).hasAttribute('data-nav')) return;
    last.current = e.target;
    if (boardRef.current) keepTabStop(boardRef.current, last);
  };
  const row = (r: BoardRow, isOpen: boolean, sub = false) => <Row key={r.key} row={r} cols={cols} open={isOpen} rel={isOpen ? '' : relKey(r, rels)} filter={filter} labels={labels} leads={leads} named={named || sub} />;
  return (
    <div ref={boardRef} className={s.board} role="group" aria-label="The story, act by act" data-role="story-board" data-size={small ? 'small' : undefined}
      onClick={press} onFocus={focus} onScroll={(e) => onScroll(e.currentTarget.scrollTop, e.currentTarget.scrollLeft)}>
      <div className={s.grid} data-chosen={rels.size ? '' : undefined} style={{ '--cols': cols.length } as React.CSSProperties}>
        <div className={s.corner} />
        {cols.map((c) => (
          <div key={c} className={s.act} data-act-head="">{board.columns[c].title}<small>{count(board.columns[c].count, 'quest')}</small></div>
        ))}
        {board.rows.flatMap((r) => {
          if (!cols.some((c) => r.cells[c].length)) return [];
          const isOpen = !!r.subs && open.has(r.key);
          return [row(r, isOpen), ...(isOpen && r.subs ? r.subs.filter((sub) => cols.some((c) => sub.cells[c].length)).map((sub) => row(sub, false, true)) : [])];
        })}
        {children}
      </div>
    </div>
  );
}
