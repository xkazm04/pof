import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

it('narrows the room list when the owner searches for a Japanese record name', async () => {
  const wanted = '桜のガーディアン';
  const other = '月の騎士';
  const source: FloorSource = {
    ...fixtureSource,
    l1: async (game, room) => {
      const result = await fixtureSource.l1(game, room);
      if (!result.ok || !result.data) return result;
      return {
        ok: true,
        data: {
          ...result.data,
          rows: result.data.rows.map((row, i) => i < 2 ? { ...row, name: i === 0 ? wanted : other } : row),
        },
      };
    },
  };
  render(<RoomPage source={source} gameId="rtai" room="characters" onOpen={vi.fn()} onBack={vi.fn()} theme={null} />);

  const search = await screen.findByPlaceholderText(/search/i);
  expect(screen.getByText(wanted, { selector: '[data-role="l1-table-row"] b' })).not.toBeNull();
  expect(screen.getByText(other, { selector: '[data-role="l1-table-row"] b' })).not.toBeNull();
  await act(async () => {
    fireEvent.change(search, { target: { value: wanted.normalize('NFD') } });
  });

  expect(screen.queryByText(wanted, { selector: '[data-role="l1-table-row"] b' })).not.toBeNull();
  expect(screen.queryByText(other, { selector: '[data-role="l1-table-row"] b' })).toBeNull();
  expect(document.querySelectorAll('[data-role="l1-table-row"]')).toHaveLength(1);

  await act(async () => {
    fireEvent.change(search, { target: { value: '山の魔術師' } });
  });
  expect(document.querySelectorAll('[data-role="l1-table-row"]')).toHaveLength(0);

  await act(async () => {
    fireEvent.change(search, { target: { value: '' } });
  });
  expect(screen.getByText(other, { selector: '[data-role="l1-table-row"] b' })).not.toBeNull();
});
