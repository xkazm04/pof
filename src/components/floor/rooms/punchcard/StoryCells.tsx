/**
 * The story group's extra table cells: the lines written on
 * Quests (with recorded takes, temporary and cast voices), Block and Unlocks on (or Lifecycle) on Achievements, and the
 * planned-but-unauthored note after the last row. Counts come from the room's collections; absent stays absent.
 */
import type { FloorL1, Row } from '@/lib/floor/types';
import { cap, fmt, plural } from '../model/text';
import { rowLines, plannedFact, type ExtraColumn } from '../model/story';
import t from './table.module.css';

export interface ColumnSpec { key: ExtraColumn; label: string; width: string; before: boolean; hint?: string }

export const COLUMN_SPECS: Readonly<Record<ExtraColumn, ColumnSpec>> = {
  lines: { key: 'lines', label: 'Lines written', width: 'minmax(190px,1fr)', before: false, hint: "Lines written and recorded, from the quest's line table" },
  block: { key: 'block', label: 'Block', width: '100px', before: true },
  trigger: { key: 'trigger', label: 'Unlocks on', width: 'minmax(190px,1fr)', before: true },
  lifecycle: { key: 'lifecycle', label: 'Lifecycle', width: '110px', before: true },
};

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

export interface StoryContext { dialogue: FloorL1 | null; voice: FloorL1 | null }

export function StoryCell({ col, row, ctx }: { col: ExtraColumn; row: Row; ctx: StoryContext }) {
  if (col === 'block' || col === 'lifecycle') return <span className={t.tagcell}>{cap(str(row[col]) || '\u2013')}</span>;
  if (col === 'trigger') {
    const goal = typeof row.goal === 'number' ? row.goal : undefined;
    return <code className={t.codecell}>{`${str(row.trigger) || '\u2013'}${goal !== undefined ? ` \u00D7 ${fmt(goal)}` : ''}`}</code>;
  }
  const L = rowLines(ctx.dialogue, ctx.voice, row);
  if (!L) return <span className={t.dvNone}>No lines linked</span>;
  const tip = `${L.n} ${plural(L.n, 'line', 'lines')} written \u00B7 ${L.voiced} with a final voice \u00B7 ${L.unknown ? `${L.unknown} not known \u00B7 ` : ''}${L.temp} with a temporary voice \u00B7 ${L.cast} with a cast voice${L.tempSource ? `\n${L.tempSource}` : ''}`;
  return (
    <span className={t.dv} data-hint={tip}>
      <span><b>{L.n}</b> {plural(L.n, 'line', 'lines')}, {L.unknown === L.n ? 'not known if recorded' : <><b>{L.voiced}</b> with a final voice{L.unknown ? `, ${L.unknown} not known` : ''}</>}</span>
      <span className={t.dvBar} aria-hidden="true">
        <i className={t.dvRec} style={{ flex: L.voiced }} />
        <i className={t.dvTemp} style={{ flex: Math.max(0, L.temp - L.voiced) }} />
        <i className={t.dvText} style={{ flex: Math.max(0, L.n - Math.max(L.temp, L.voiced)) }} />
      </span>
    </span>
  );
}

/** After the last row: what the set plans but has not authored (a fact of the collection), as a dashed ghost row. */
export function PlannedRow({ c }: { c: FloorL1 }) {
  const f = plannedFact(c);
  if (!f) return null;
  return (
    <div className={t.ghost} role="note">
      <span data-hint={f.source}><b>{`${f.value} planned in all`}</b>{` \u00B7 ${c.rows.length} written so far; the rest have no record yet, so they have no row`}</span>
    </div>
  );
}
