/**
 * What the Desk shows while a record is read: the page's own frame, so nothing jumps when the record arrives. The
 * name and picture come from the room's list when it is known. The grey bars appear after a short delay: a record
 * that arrives at once never flashes them.
 */
import type { DirEntry } from './directory';
import { KIND_LABEL } from './labels';
import s from './DeskSkeleton.module.css';
import r from './Record.module.css';

const COLUMNS: Readonly<Record<string, number>> = { character: 5, weapon: 6, ability: 6, spell: 6, economy: 4, achievement: 4 };

export default function DeskSkeleton({ kind, entry }: { kind: string; entry?: DirEntry }) {
  const cols = COLUMNS[kind];
  return (
    <div className={s.page} role="status" aria-label={`Opening ${entry?.name ?? 'the record'}`} data-testid="desk-skeleton">
      <div className={r.head}>
        <div className={r.identity}>
          <div className={r.eyeline}><span className={r.stamp}>{KIND_LABEL[kind] ?? 'Record'}</span></div>
          {entry ? <h1 data-long={entry.name.length > 18 || undefined} data-longest={entry.name.length > 34 || undefined}>{entry.name}</h1> : <div className={s.title} />}
        </div>
      </div>
      <div className={[s.sheet, cols ? '' : s.plain].join(' ')} aria-hidden="true">
        {Array.from({ length: cols ?? 1 }, (_, i) => <div key={i} className={s.col}><i /><span /><span /><span /></div>)}
      </div>
      <div className={s.lines} aria-hidden="true"><span /><span /></div>
    </div>
  );
}
