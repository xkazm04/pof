/** A problem's title keeps its own end mark in the band: a question is not followed by a full stop. */
import { describe, expect, it, vi } from 'vitest';
import type { FloorL0 } from '@/lib/floor/types';
import type { RoomSummary } from '@/components/floor/plan/summary';
import { roomTroubles } from '@/components/floor/rooms/troubles/roomTroubles';
import { placeBlockers } from '@/components/floor/plan/blockers';

vi.mock('@/components/floor/plan/blockers', () => ({ placeBlockers: vi.fn() }));

const wordsOf = (title: string) => {
  vi.mocked(placeBlockers).mockReturnValue({ byRoom: new Map([['tech', [{ id: 'p', title, name: 'x', who: 'An agent acts next', asks: false }]]]) } as unknown as ReturnType<typeof placeBlockers>);
  const sum = { area: { metrics: [] } } as unknown as RoomSummary;
  return roomTroubles({ gameId: 'g', room: 'tech', l0: {} as FloorL0, sum, sums: [], hall: null, collections: [] }).items[0].text;
};

describe('the words of a problem in the band', () => {
  it.each([['Which device?', 'Which device? An agent acts next'], ['It is dark', 'It is dark. An agent acts next'], ['It is dark.', 'It is dark. An agent acts next']])('%s', (title, words) => {
    expect(wordsOf(title)).toBe(words);
  });
});
