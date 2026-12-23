import { describe, expect, it } from 'vitest';
import type { Docket, Entry } from '@/components/floor/hall/docket';
import { accepts, DEFAULT_VIEW, railOf } from '@/components/floor/hall/queue';

/** Only what the rail reads of an entry. */
const entry = (id: string, over: Partial<Entry>): Entry => ({
  id, kind: 'decision', name: id, state: '', sub: '', bucket: 'Choose an option', rank: 3, waiting: true, fresh: false, rounds: [], search: id, ...over,
} as unknown as Entry);

describe('a question that is with the agent, in the rail', () => {
  const away = entry('away', { waiting: false, bucket: 'With the agent' });
  const mine = entry('mine', {});
  const settled = entry('settled', { waiting: false, bucket: 'Settled' });
  const d = { visuals: [away, mine, settled] } as unknown as Docket;

  it('has its own group on Art & motion, not "Recorded"', () => {
    const groups = railOf(d, { ...DEFAULT_VIEW, tab: 'visuals' }, new Set()).groups;
    expect(Object.fromEntries(groups.map((g) => [g.label, g.entries.map((e) => e.id)]))).toEqual({
      'Waiting on you': ['mine'], 'With the agent': ['away'], Recorded: ['settled'],
    });
  });

  it('is neither "For you" nor "Settled"', () => {
    const shown = (k: string) => [away, mine, settled].filter((e) => accepts(d, 'visuals', e, k, new Set())).map((e) => e.id);
    expect(shown('open')).toEqual(['mine']);
    expect(shown('done')).toEqual(['settled']);
  });
});
