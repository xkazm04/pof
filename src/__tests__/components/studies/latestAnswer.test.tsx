import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StudiesRoom } from '@/components/studies/StudiesRoom';
import type { Since } from '@/lib/studies/since/changes';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function answer(name: string, from: string) {
  const to = '2026-12-29T12:00:00Z';
  const data: Since = {
    from, to,
    counts: { added: 1, changed: 0, decided: 0, removed: 0, other: 0 },
    groups: [{ id: 'quests', title: 'Quests', changes: [{ name, how: 'added', at: to, who: 'Ada', says: name + ' was added.' }] }],
    who: [{ who: 'Ada', count: 1 }],
    touched: [],
  };
  return Response.json({ success: true, data });
}

it('keeps the newest study answer when an earlier read of the same filter arrives late', async () => {
  const firstDay = Promise.withResolvers<Response>();
  const lastDay = Promise.withResolvers<Response>();
  const month = Promise.withResolvers<Response>();
  const dayStart = '2026-12-28T12:00:00Z';
  const fetchStudy = vi.fn()
    .mockResolvedValueOnce(answer('Old Ferry', '2026-12-22T12:00:00Z'))
    .mockReturnValueOnce(firstDay.promise)
    .mockReturnValueOnce(month.promise)
    .mockReturnValueOnce(lastDay.promise);
  vi.stubGlobal('fetch', fetchStudy);
  render(<StudiesRoom gameId="mine" room="study-since" onBack={() => {}} />);
  await screen.findByText('Old Ferry');

  const choosePeriod = (value: string) => {
    fireEvent.change(screen.getByLabelText('Time period'), { target: { value } });
  };
  choosePeriod('1d');
  choosePeriod('30d');
  choosePeriod('1d');
  expect(fetchStudy).toHaveBeenCalledTimes(4);

  await act(async () => lastDay.resolve(answer('Moonlit Crossing', dayStart)));
  expect(screen.queryByText('Moonlit Crossing')).not.toBeNull();

  await act(async () => firstDay.resolve(answer('Old Ferry', dayStart)));
  expect(screen.queryByText('Moonlit Crossing'), 'the later Past day answer should still be displayed').not.toBeNull();
});
