/**
 * How far something is, in the one wording every room uses: "7 of 10", and what nobody knows apart ("0 of 1, 6
 * unknown"): unknown is not "not done". What does not apply is not counted, and what is reported done is named apart
 * (`states.ts`). Pure.
 */
import type { L1Coverage } from '@/lib/floor/types';
import { reportedCount } from '@/lib/floor/states';
import type { Entry, RoomIndex } from './catalog';
import { isRowGap, rollupEntry } from './catalog';
import { fmt } from './text';

export interface Progress { done: number; of: number; unknown: number; reported?: number }

export function progressOf(states: readonly string[]): Progress {
  const p: Progress = { done: 0, of: 0, unknown: 0 };
  for (const s of states) {
    if (s === 'n/a') continue;
    if (s === 'unknown') { p.unknown++; continue; }
    p.of++;
    if (s === 'done') p.done++;
    if (s === 'reported') p.reported = (p.reported ?? 0) + 1;
  }
  return p;
}

/** `after` stands after the counts ("3 of 4 done"); the reported count follows it, so it is never read as done. */
export function progressWords(p: Progress, after = ''): string {
  const said = p.of ? `${fmt(p.done)} of ${fmt(p.of)}${p.unknown ? `, ${fmt(p.unknown)} unknown` : ''}` : p.unknown ? `${fmt(p.unknown)} unknown` : 'Nothing to do';
  return [`${said}${after}`, reportedCount(p.reported ?? 0)].filter(Boolean).join(', ');
}

/**
 * The room's records that are reported done, as its tile counts them: a record by its columns rolled up, an achievement
 * by whether it is built (its other columns are about its design).
 */
export function reportedRecords(idx: RoomIndex): number {
  const built = idx.collection.node === 'achievements';
  return idx.storyEntries.filter((d) => (built ? d.row.coverage.implemented : d.record ?? rollupEntry(d)) === 'reported').length;
}

/** `Concept Brief` -> "concept brief"; an acronym stays ("3D mesh", "UE packaging"). */
const inSentence = (label: string): string => label.split(' ').map((w) => (/^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w)).join(' ');

export interface NextMove { d: Entry; text: string }

/**
 * One record and one thing to do with it: the record's first step that is not done, as its own page names it; a room
 * without steps takes the column the next gap is in.
 */
export function nextMove(idx: RoomIndex, d: Entry, shortLabels: readonly string[], facet: number): NextMove | null {
  // "Start the beat" of a beat says nothing: the record is the thing itself.
  // A file is found or lost; nobody starts one.
  if (idx.collection.node === 'asset-files') return isRowGap(d.states[facet]) ? { d, text: 'find its file' } : null;
  const say = (state: L1Coverage | undefined, label: string): NextMove => ({ d, text: /^(?:Beat|Quest)$/.test(label) ? (state === 'partial' ? 'started, not done' : 'not started yet') : `${state === 'partial' ? 'finish' : 'start'} the ${inSentence(label)}` });
  const step = idx.steps.find((f) => isRowGap(d.row.coverage[f.key]));
  if (step) {
    const state = d.row.coverage[step.key];
    // An enemy's checks are sentences ("Moves in a way of its own"), not things to start.
    return step.label.split(' ').length > 4 || /^(?:Its|The|A|An) /.test(step.label) ? { d, text: `\u201C${step.label}\u201D is ${state === 'partial' ? 'partly met' : 'not met yet'}` } : say(state, step.label);
  }
  // What was made and is lost again is not to be finished: its own reason says it ("The picture made for it is no longer...").
  const why = d.states[facet] === 'partial' ? d.row.detail?.[idx.fs[facet].key] : undefined;
  if (why && /\bno longer\b/.test(why)) return { d, text: 'bring its picture file back' };
  return isRowGap(d.states[facet]) ? say(d.states[facet], shortLabels[facet]) : null;
}
