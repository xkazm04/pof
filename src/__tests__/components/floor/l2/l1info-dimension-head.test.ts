/** A decision's heading: the sentence beside the Hall's own word says what comes next and never repeats the word. */
import { describe, expect, it } from 'vitest';
import { comesNext } from '@/components/floor/l2/dimension/words';
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import { DECISION_STATE, DECISION_STATES, isSettled } from '@/lib/floor/states';

type Head = Parameters<typeof comesNext>[0];
const item = (over: Partial<DimensionItem>): Head => ({ state: 'proposed', settled: false, basis: 'draft', problems: [], ...over } as DimensionItem);

describe('what comes next for a decision', () => {
  it('sends an unsettled one to the Hall and lets work build on a settled one', () => {
    expect(comesNext(item({}))).toBe('Waits for your answer in the Hall.');
    expect(comesNext(item({ state: 'open', basis: 'none' }))).toContain('Nothing is drafted yet.');
    expect(comesNext(item({ state: 'confirmed', settled: true, basis: 'answer' }))).toBe('Work can build on it.');
    expect(comesNext(item({ state: 'na', settled: true, basis: 'none' }))).toBe('This game does without it.');
  });
  it('never repeats the state word, nor a production state', () => {
    for (const state of DECISION_STATES) for (const basis of ['answer', 'draft', 'none'] as const) {
      const said = comesNext(item({ state, basis, settled: isSettled(state) })).toLowerCase();
      for (const w of [DECISION_STATE[state].word, 'Partial', 'Done', 'Missing']) expect(said).not.toContain(w.toLowerCase());
    }
  });
});
