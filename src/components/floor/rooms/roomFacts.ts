/**
 * The room's words (the prototype's `room.js` `mast`, `story.js` `figures`, `catalog.js` `indexArea` notes): the
 * eyebrow, the headline figures in the room's own words, the Source link's label, the margin note. Pure.
 */
import type { FloorL1 } from '@/lib/floor/types';
import type { RoomSummary } from '../plan/summary';
import type { RoomIndex } from './model/catalog';
import { lineStats, ledgerItems, plannedFact, type LineStats } from './model/story';
import { fmt, plural } from './model/text';
import type { Figure } from './mast/RoomMast';

export const UNMEASURED: ReadonlySet<string> = new Set(['no-source', 'not-in-genre', 'decision-only', 'proposed']);

/** The first sentence of a note (the margin keeps it short; the Sources sheet has the rest). */
export const firstSentence = (t: string | undefined): string => (t ?? '').split(/(?<=\.) /)[0];

export function eyebrowOf(c: FloorL1 | null, sum: RoomSummary | null, wing: string): string {
  if (c?.synthetic) return `Synthetic \u00B7 ${c.title}`;
  return sum ? `${wing} wing \u00B7 ${sum.honest.short ?? sum.honest.word}` : wing;
}

export function sourceLabelOf(c: FloorL1 | null, sum: RoomSummary | null): string {
  if (sum?.early) return 'Early pipeline \u00B7 Source';
  if (c?.synthetic) return 'Synthetic source';
  if (sum && UNMEASURED.has(sum.state)) return 'Decision sources';
  return 'Source & measures';
}

/** The room's margin note: what a partial room is not, a fixture-only room, a trimmed read model. */
export function marginOf(c: FloorL1, sum: RoomSummary | null): string {
  const parts: string[] = [];
  if (c.synthetic) parts.push(c.proposedNode ? 'Synthetic \u00B7 Fixture-only room' : 'Synthetic');
  else if (sum?.state === 'partial') parts.push(firstSentence(c.partial ?? sum.note) || 'Partial');
  if (c.total !== undefined && c.total > c.rows.length) parts.push(`${fmt(c.rows.length)} of ${fmt(c.total)} records in this read model`);
  return parts.join(' \u00B7 ');
}

export interface FigureInput {
  home: FloorL1;
  shown: FloorL1;
  idx: RoomIndex | null;
  dialogue: FloorL1 | null;
  voice: FloorL1 | null;
  lines: boolean;
  sum: RoomSummary | null;
}

const fig = (n: number | string, label: string, of?: string): Figure => ({ n: typeof n === 'number' ? fmt(n) : n, label, ...(of ? { of } : {}) });

/** The headline figures under the title, in the room's own words; null = say the room's note instead. */
export function figuresOf({ home, shown, idx, dialogue, voice, lines, sum }: FigureInput): Figure[] | string {
  const L: LineStats | null = dialogue ? lineStats(dialogue.rows, voice) : null;
  if (lines && L) return [fig(L.n, 'lines'), fig(L.voiced, 'recorded'), ...(L.temp ? [fig(L.temp, 'TEMP')] : [])];
  if (home.node === 'quests' && L) {
    const q = home.rows.filter((r) => r.kind === 'quest').length;
    return [fig(q, plural(q, 'quest', 'quests')), fig(home.rows.length - q, 'beats'), fig(L.n, 'lines')];
  }
  if (home.economy?.length) {
    const items = ledgerItems(home);
    const dec = items.filter((x) => x.item.kind === 'decision').length;
    return [fig(items.length, 'items'), ...(dec ? [fig(dec, 'decisions')] : [])];
  }
  const planned = plannedFact(shown);
  if (planned && idx) return [fig(shown.rows.length, 'authored'), fig(planned.value, 'planned'), fig(idx.gaps, 'incomplete')];
  if (shown.rows.length && idx) {
    const rich = idx.fs.length > 0;
    const noun = idx.hasActs ? 'story records' : plural(shown.rows.length, 'entry', 'entries');
    return [fig(shown.rows.length, noun), ...(rich ? [fig(idx.gaps, 'incomplete')] : [])];
  }
  if (sum?.state === 'measured') return shown.cards?.length && !shown.facts?.some((f) => f.kind === 'stack') ? 'Design decisions' : 'Build evidence & decisions';
  return firstSentence(shown.partial ?? sum?.note ?? sum?.honest.word ?? '');
}
