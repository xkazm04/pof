import { createRef } from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';
import type { Result } from '@/types/result';

const gate = vi.hoisted(() => ({ open: () => {}, wait: Promise.resolve() as Promise<void> }));
vi.mock('@/components/floor/shell/sources', () => ({
  pickSource: async (g: 'rtai') => {
    const x = floorFixture(g);
    const ok = <T,>(data: T): Result<T, string> => ({ ok: true, data });
    return {
      ok: true, gameId: g, mode: 'api', l0: x.l0, theme: null,
      source: {
        l1: async (_: string, room: string): Promise<Result<FloorL1 | null, string>> => { if (room === 'characters') await gate.wait; return ok(x.l1.find((c) => c.node === room) ?? null); },
        l2Index: async () => ok(x.l2.index), lore: async () => ok(x.lore ?? null), hall: async () => ok(x.hall),
      },
    };
  },
}));
import { FindDialog, type FindHandle } from '@/components/floor/find/FindDialog';
import { useRecent } from '@/components/floor/find/recent';

beforeEach(() => { useRecent.setState({ list: [] }); });
afterEach(cleanup);

describe('Find, the dialog', () => {
  it('Enter waits for the rooms still being read, then opens the best match and remembers it', async () => {
    gate.wait = new Promise<void>((go) => { gate.open = go; });
    const onOpen = vi.fn(), handle = createRef<FindHandle>();
    const { container } = render(<FindDialog handle={handle} gameId="rtai" games={[{ id: 'rtai', title: 'RTAI' }]} art={() => ({ src: 'a.webp' })} media={(g, p) => `${g}/${p}`} onOpen={onOpen} onClose={() => {}} />);
    const options = () => [...container.querySelectorAll('[role="option"]')];
    await waitFor(() => expect(options().length).toBeGreaterThan(5));
    fireEvent.change(container.querySelector('input') as HTMLInputElement, { target: { value: 'rivet' } });
    act(() => handle.current?.go());
    expect(onOpen).not.toHaveBeenCalled();
    expect(container.querySelector('[role="status"]')?.textContent).toContain('when every room is read');
    await act(async () => { gate.open(); });
    await waitFor(() => expect(onOpen).toHaveBeenCalledTimes(1));
    expect(onOpen.mock.calls[0][0]).toMatchObject({ name: 'Rivet', at: { layer: 'item', kind: 'character', key: 'rivet' } });
    expect(useRecent.getState().list[0]).toMatchObject({ name: 'Rivet', at: 'characters/character:rivet' });
  });

  it('arrows move one selection, wrap at the ends, and the field names the selected option', async () => {
    const handle = createRef<FindHandle>();
    const { container } = render(<FindDialog handle={handle} gameId="rtai" games={[{ id: 'rtai', title: 'RTAI' }]} art={() => ({ src: 'a.webp' })} media={(g, p) => `${g}/${p}`} onOpen={() => {}} onClose={() => {}} />);
    const picked = () => container.querySelectorAll('[role="option"][aria-selected="true"]');
    await waitFor(() => expect(picked().length).toBe(1));
    const first = picked()[0].id;
    act(() => handle.current?.move(-1));
    expect(picked()).toHaveLength(1);
    expect(picked()[0].id).not.toBe(first);
    expect(container.querySelector('input')?.getAttribute('aria-activedescendant')).toBe(picked()[0].id);
    act(() => handle.current?.move(1));
    expect(picked()[0].id).toBe(first);
  });
});
