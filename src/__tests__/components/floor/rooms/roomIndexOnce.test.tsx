/** A room's index is built once for its collection, however often the owner comes back to it. */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';

const built = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/components/floor/rooms/model/catalog', async (load) => {
  const real = await load<typeof import('@/components/floor/rooms/model/catalog')>();
  return { ...real, indexRoom: (c: Parameters<typeof real.indexRoom>[0]) => { built.n += 1; return real.indexRoom(c); } };
});
import RoomPage from '@/components/floor/rooms/RoomPage';
import { visibleRowIds } from '@/components/floor/rooms/model/visibleIds';
import { fixtureSource } from '@/components/floor/data/floorSource';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(cleanup);

it('room, record and room again: one pass over the rows', async () => {
  const got = await fixtureSource.l1('rtai', 'characters');
  if (!got.ok || !got.data) throw new Error('no characters');
  const held: FloorL1 = got.data, source = { ...fixtureSource, l1: async (g: string, r: string) => (r === 'characters' ? { ok: true as const, data: held } : fixtureSource.l1(g, r)) };
  const visit = async () => {
    const { container: c, unmount } = render(<RoomPage source={source} gameId="rtai" room="characters" onOpen={vi.fn()} onBack={vi.fn()} theme={null} />);
    await waitFor(() => expect(c.querySelectorAll('[data-role="l1-table-row"]')).toHaveLength(8));
    await act(async () => {});
    unmount();
  };
  await visit();
  expect(visibleRowIds(held, '')).toHaveLength(8); // what the record page's previous and next walk
  await visit();
  expect(built.n).toBe(1);
});
