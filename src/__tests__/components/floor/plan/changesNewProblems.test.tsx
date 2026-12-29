import { afterEach, expect, it } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { useSeen } from '@/components/floor/plan/seen';
import { summarize } from '@/components/floor/plan/summary';
import type { FloorL0 } from '@/lib/floor/types';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

it('reports a new problem in a room that already has twenty open problems', () => {
  const sums = [summarize({
    id: 'quests', label: 'Quests', group: 'story', state: 'measured',
    metrics: [{ label: 'quests', value: 45 }],
  }, undefined)];
  const problem = (rank: number, title: string) => ({
    id: `quest-problem-${rank}`, rank, kind: 'bug', dimension: 'story.quests',
    area: 'quests', severity: 'medium', title, openedAt: '2026-12-29',
  });
  const title = 'The lighthouse quest cannot be turned in';
  const before = {
    gameId: 'harbor',
    blockers: Array.from({ length: 20 }, (_, i) => problem(i + 1, `Quest issue ${i + 1}`)),
  } satisfies Pick<FloorL0, 'gameId' | 'blockers'>;
  const { result, rerender } = renderHook((l0) => useSeen(l0.gameId, sums, true, l0), { initialProps: before });

  expect(result.current.list).toEqual([]);
  rerender({ ...before, blockers: [...before.blockers, problem(21, title)] });

  expect(result.current.list).toContainEqual(expect.objectContaining({
    id: 'quests',
    lines: expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining(title) })]),
  }));
});
