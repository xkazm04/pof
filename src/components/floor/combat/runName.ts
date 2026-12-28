/** What a test run is called. A day is enough until two runs have the same one: then each also says what tells it from the other. Pure. */
import type { CombatResult } from '@/lib/floor/model/combat';
import { day } from './model';

type Run = Pick<CombatResult, 'id' | 'title' | 'ranAt'>;
const isoOf = (r: Run): string => (r.ranAt ? new Date(r.ranAt.iso).toISOString() : '');
const dayOf = (r: Run): string => isoOf(r).slice(0, 10);
/** Hours and minutes; '' without a date, or when only the day is known. */
const timeOf = (r: Run): string => (isoOf(r).endsWith('T00:00:00.000Z') ? '' : isoOf(r).slice(11, 16));

/** After the day: nothing when no other run has it, else the title, the time, or the name it is recorded under, the first of them that is its own. */
function apart(r: Run, all: readonly Run[], titled = false): string {
  const twins = all.filter((x) => x.id !== r.id && dayOf(x) === dayOf(r));
  const alike = twins.filter((x) => x.title === r.title), title = ` \u201C${r.title}\u201D`;
  if (!twins.length || (titled && !alike.length)) return '';
  if (!alike.length) return title;
  return timeOf(r) && twins.every((x) => timeOf(x) !== timeOf(r)) ? ` at ${timeOf(r)} UTC` : `${titled ? '' : title} (${r.id})`;
}

/** In a sentence: "the test of 28 December 2026", or with the title, the time or the id behind it when that day had more than one. */
export const testOf = (r: Run, all: readonly Run[]): string => `the test ${r.ranAt ? `of ${day(r.ranAt.iso)}` : 'without a date'}${apart(r, all)}`;
/** The same with the day as an agent writes it. */
export const testMark = (r: Run, all: readonly Run[]): string => `test ${r.ranAt ? `of ${dayOf(r)}` : 'without a date'}${apart(r, all)}`;
/** In a list of them; the day first, since a long name is cut off at its end. */
export const runLabel = (r: Run, all: readonly Run[]): string => `${r.ranAt ? day(r.ranAt.iso) : 'No date'}${apart(r, all, true)}: ${r.title}`;
