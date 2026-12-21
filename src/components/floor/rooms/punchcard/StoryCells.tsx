/**
 * The story group's extra table cells (the prototype's `story.js` `columns`, `afterRows`): Dialogue / voice on
 * Quests (lines written, recorded takes, TEMP, cast), Block and Unlocks on (or Lifecycle) on Achievements, and the
 * planned-but-unauthored note after the last row. Counts come from the room's collections; absent stays absent.
 */
import type { FloorL1, Row } from '@/lib/floor/types';
import { COVERAGE_STATE } from '@/lib/floor/states';
import { cap, fmt } from '../model/text';
import { rowLines, plannedFact, type ExtraColumn } from '../model/story';
import t from './table.module.css';

export interface ColumnSpec { key: ExtraColumn; label: string; width: string; before: boolean; hint?: string }

export const COLUMN_SPECS: Readonly<Record<ExtraColumn, ColumnSpec>> = {
  lines: { key: 'lines', label: 'Dialogue / voice', width: 'minmax(200px,1.5fr)', before: false, hint: "Lines written, recorded takes and TEMP voices, from the quest's line table. The lines themselves are L3." },
  block: { key: 'block', label: 'Block', width: 'minmax(92px,.7fr)', before: true },
  trigger: { key: 'trigger', label: 'Unlocks on', width: 'minmax(170px,1.25fr)', before: true },
  lifecycle: { key: 'lifecycle', label: 'Lifecycle', width: 'minmax(100px,.8fr)', before: true },
};

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

export interface StoryContext { dialogue: FloorL1 | null; voice: FloorL1 | null }

export function StoryCell({ col, row, ctx }: { col: ExtraColumn; row: Row; ctx: StoryContext }) {
  if (col === 'block' || col === 'lifecycle') return <span className={t.tagcell}>{cap(str(row[col]) || '\u2013')}</span>;
  if (col === 'trigger') {
    const goal = typeof row.goal === 'number' ? row.goal : undefined;
    return <span className={t.codecell}><code>{str(row.trigger) || '\u2013'}</code>{goal !== undefined && <small>{`goal ${fmt(goal)}`}</small>}</span>;
  }
  const L = rowLines(ctx.dialogue, ctx.voice, row);
  if (!L) {
    return (
      <span className={`${t.dv} ${t.dvNone}`}>
        <span className={t.flag}><i aria-hidden="true">{COVERAGE_STATE.unknown.glyph}</i>No lines</span>
      </span>
    );
  }
  const tip = `${L.n} lines \u00B7 ${L.voiced} recorded takes \u00B7 ${L.temp} TEMP \u00B7 ${L.cast} with a cast voice${L.tempSource ? `\n${L.tempSource}` : ''}`;
  return (
    <span className={t.dv} data-hint={tip}>
      <span className={t.dvTop}><b>{L.n}</b> lines <span className={t.dvSep}>{'\u00B7'}</span> <b>{L.voiced}</b> voiced</span>
      <span className={t.dvBar} aria-hidden="true">
        <i className={t.dvRec} style={{ flex: L.voiced }} />
        <i className={t.dvTemp} style={{ flex: Math.max(0, L.temp - L.voiced) }} />
        <i className={t.dvText} style={{ flex: Math.max(0, L.n - Math.max(L.temp, L.voiced)) }} />
      </span>
      <small>{`${L.temp ? `${L.temp} TEMP \u00B7 ` : ''}cast ${L.cast}/${L.n}`}</small>
    </span>
  );
}

/** After the last row: what the set plans but has not authored (a fact of the collection), as a dashed ghost row. */
export function PlannedRow({ c }: { c: FloorL1 }) {
  const f = plannedFact(c);
  if (!f) return null;
  return (
    <div className={t.ghost} role="note">
      <span className={t.gPlus} aria-hidden="true">+</span>
      <span><b>{`${f.value} planned in all`}</b>{f.decision ? ` (decision ${f.decision})` : ''}{` \u00B7 ${c.rows.length} authored so far \u00B7 the rest have no record yet, so they have no row`}</span>
      <small>{f.source}</small>
    </div>
  );
}
