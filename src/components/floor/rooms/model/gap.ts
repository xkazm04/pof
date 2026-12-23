/**
 * Where a room stands and what its next gap is, in words the mast can print: per measured column how many records
 * are done, reported done, started and not started, and the column with the most records not started (a tie goes to the earlier
 * column, the order production runs in). A column nothing measures is listed as such and never counted as a gap.
 */
import type { Entry, RoomIndex } from './catalog';

export interface Tally { done: number; reported: number; partial: number; missing: number; unknown: number; na: number; total: number }

export function tallies(idx: RoomIndex): Tally[] {
  const out: Tally[] = idx.fs.map(() => ({ done: 0, reported: 0, partial: 0, missing: 0, unknown: 0, na: 0, total: 0 }));
  for (const d of idx.storyEntries) {
    d.states.forEach((s, i) => {
      out[i][s === 'n/a' ? 'na' : s]++;
      out[i].total++;
    });
  }
  return out;
}

export interface NextGap { facet: number; state: 'missing' | 'partial'; count: number; of: number; first: Entry }

export function nextGap(idx: RoomIndex, t: readonly Tally[] = tallies(idx)): NextGap | null {
  for (const state of ['missing', 'partial'] as const) {
    let best = -1;
    t.forEach((x, i) => { if (x[state] > (best < 0 ? 0 : t[best][state])) best = i; });
    if (best < 0) continue;
    const first = idx.storyEntries.find((d) => d.states[best] === state);
    if (first) return { facet: best, state, count: t[best][state], of: t[best].total - t[best].na - t[best].unknown, first };
  }
  return null;
}
