/** A game Find could not read is said, and asked for again the next time Find opens. */
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';

const server = vi.hoisted(() => ({ down: true, asked: [] as string[] }));
vi.mock('@/components/floor/shell/sources', () => ({
  pickSource: async (g: 'rtai' | 'castra-clausa') => {
    server.asked.push(g);
    if (g === 'castra-clausa' && server.down) return { ok: false, gameId: g, error: 'offline' };
    const x = floorFixture(g);
    const ok = <T,>(data: T) => ({ ok: true as const, data });
    return { ok: true, gameId: g, mode: 'api', l0: x.l0, source: { l1: async (_: string, room: string) => ok(x.l1.find((c) => c.node === room) ?? null), l2Index: async () => ok(x.l2.index), lore: async () => ok(x.lore ?? null), hall: async () => ok(x.hall) } };
  },
}));
import { useFindIndex } from '@/components/floor/find/useFindIndex';

afterEach(cleanup);

it('counts the game it could not read, and reads it when Find opens again', async () => {
  const open = () => renderHook(() => useFindIndex('rtai', ['rtai', 'castra-clausa']));
  const first = open();
  await waitFor(() => expect(first.result.current.reading).toBeNull());
  expect(first.result.current.failed).toBe(1);
  first.unmount();
  server.down = false;
  const second = open();
  await waitFor(() => expect(second.result.current.indexes.map((x) => x.gameId)).toEqual(['rtai', 'castra-clausa']));
  await waitFor(() => expect(second.result.current.failed).toBe(0));
});
