/**
 * The room's words (the prototype's `room.js` `mast`, `story.js` `figures`, `catalog.js` `indexArea` notes): the
 * eyebrow, the headline figures in the room's own words, the Source link's label, the margin note. Pure.
 */
import type { FloorL1 } from '@/lib/floor/types';
import { decisionsOf } from './report/decisionModel';
import type { RoomSummary } from '../plan/summary';
import type { RoomIndex } from './model/catalog';
import { lineStats, ledgerItems, plannedFact, type LineStats } from './model/story';
import { reportedRecords } from './model/progress';
import { fmt, plural } from './model/text';
import type { Figure } from './mast/RoomMast';

export const UNMEASURED: ReadonlySet<string> = new Set(['no-source', 'not-in-genre', 'decision-only', 'proposed']);

/** The first sentence of a note (the margin keeps it short; the Sources sheet has the rest). */
export const firstSentence = (t: string | undefined): string => (t ?? '').split(/(?<=\.) /)[0];

/** A source's own bookkeeping ("decision dimension systems.combat only; no count") is never the room's copy. */
const BOOKKEEPING = /\bdimensions?\b|\bno (?:\S+ )?(?:count|source)\b|\bserved\b|\bGET \/|\/api\/|\bcli\b/i;
export const plainNote = (t: string | undefined): string => { const first = firstSentence(t); return BOOKKEEPING.test(first) ? '' : first; };

/** The room's note without what is lost: the band under the mast says that. */
const undamaged = (sum: RoomSummary | null): string | undefined => {
  const damage = sum?.area.damage;
  return !damage || !sum?.note ? sum?.note : sum.note.replace(damage, '').trim() || undefined;
};

export function eyebrowOf(c: FloorL1 | null, sum: RoomSummary | null, wing: string): string {
  if (c?.synthetic) return `Synthetic \u00B7 ${c.title}`;
  return sum ? `${wing} wing \u00B7 ${sum.honest.short ?? sum.honest.word}` : wing;
}

export function sourceLabelOf(c: FloorL1 | null, sum: RoomSummary | null): string {
  if (sum?.early) return 'Early pipeline \u00B7 Source';
  if (c?.synthetic) return 'Synthetic source';
  if (sum && UNMEASURED.has(sum.state)) return 'Decision sources';
  return 'Sources';
}

/** The room's margin note: what a partial room is not, a fixture-only room, a trimmed read model. */
export function marginOf(c: FloorL1, sum: RoomSummary | null): string {
  const parts: string[] = [];
  if (c.synthetic) parts.push(c.proposedNode ? 'Synthetic \u00B7 Fixture-only room' : 'Synthetic');
  else if (sum?.state === 'partial') parts.push(firstSentence(c.partial ?? undamaged(sum)) || 'Partial');
  if (c.total !== undefined && c.total > c.rows.length) parts.push(`${fmt(c.rows.length)} of ${fmt(c.total)} records are listed here`);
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
  if (lines && L) return [fig(L.n, 'lines'), ...(L.unknown === L.n ? [] : [fig(L.voiced, 'with a final voice')]), ...(L.unknown ? [fig(L.unknown, 'not known if recorded')] : []), ...(L.temp ? [fig(L.temp, 'with temporary voices')] : [])];
  if (home.node === 'quests' && L) {
    const q = home.rows.filter((r) => r.kind === 'quest').length;
    return [fig(q, plural(q, 'quest', 'quests')), fig(home.rows.length - q, 'beats'), fig(L.n, 'lines')];
  }
  if (home.economy?.length) {
    const items = ledgerItems(home);
    const dec = items.filter((x) => x.item.kind === 'decision').length;
    return [fig(items.length, !dec && items.every((x) => typeof x.row?.baseAmount === 'number') ? 'flows' : 'items'), ...(dec ? [fig(dec, 'decisions')] : [])];
  }
  const planned = plannedFact(shown);
  // Reported work is its own figure wherever there is any: it is in neither "incomplete" nor anything called done.
  const n0 = idx ? reportedRecords(idx) : 0, said = n0 ? [fig(n0, 'reported done')] : [];
  if (planned && idx) return [fig(shown.rows.length, 'authored'), fig(planned.value, 'planned'), fig(idx.gaps, 'incomplete'), ...said];
  if (shown.rows.length && idx) {
    if (idx.hasActs) return [fig(idx.acts.length, plural(idx.acts.length, 'act', 'acts')), fig(idx.storyEntries.length, 'records'), fig(idx.gaps, 'incomplete'), ...said];
    const n = shown.rows.length;
    // Two equal numbers side by side say one thing twice: "39 entries, all incomplete".
    if (idx.fs.length && idx.gaps === n && n > 1) return [fig(n, 'entries'), fig('All', 'incomplete'), ...said];
    return [fig(n, plural(n, 'entry', 'entries')), ...(idx.fs.length ? [fig(idx.gaps, 'incomplete')] : []), ...said];
  }
  if (shown.node === 'llm-cost') return 'The studio\u2019s spend, with this game\u2019s known share';
  if (shown.checks && !shown.cards?.length && !shown.facts?.length) return 'What the game\u2019s own checks say';
  if (shown.node === 'game-history') return 'Read from the history of the game\u2019s own folder';
  // Nothing left to count and something lost: no word that sounds like a measurement.
  if (sum?.area.damage && !shown.cards?.length && !shown.facts?.length) return 'Not counted';
  if (sum && UNMEASURED.has(sum.state)) {
    // How many are settled stands beside the list itself.
    const n = decisionsOf(shown).length;
    if (n) return [fig(n, plural(n, 'decision', 'decisions'))];
  }
  if (sum?.state === 'measured') return shown.cards?.length && !shown.checks && !shown.facts?.some((f) => f.kind === 'stack') ? 'Design decisions' : 'Build evidence & decisions';
  return plainNote(shown.partial) || plainNote(undamaged(sum)) || (sum?.honest.word ?? '');
}
