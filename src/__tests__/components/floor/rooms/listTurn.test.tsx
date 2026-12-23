/** Another page, order or search shows its first rows, wherever the last list was scrolled to. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });

const base = floorFixture('rtai').l1.find((c) => c.node === 'characters') as FloorL1;
const long: FloorL1 = { ...base, rows: Array.from({ length: 250 }, (_, i) => ({ ...base.rows[i % base.rows.length], id: `r${i}`, name: `Person ${i}` })) };
const source = (): FloorSource => ({ ...fixtureSource, l1: async (g, r) => (r === 'characters' ? { ok: true, data: { ...long } } : fixtureSource.l1(g, r)) });

async function open(as: string) {
  window.history.replaceState(null, '', `/layout?v=cockpit&g=rtai&at=characters&list=characters&as=${as}`);
  const page = (s: FloorSource) => <RoomPage source={s} gameId="rtai" room="characters" onOpen={vi.fn()} onBack={vi.fn()} theme={null} />;
  const r = render(page(source()));
  await waitFor(() => expect(r.container.querySelector('[data-role="l1-scroller"]')).not.toBeNull());
  await act(async () => {});
  const box = () => r.container.querySelector('[data-role="l1-scroller"]') as HTMLElement;
  const scroll = () => { box().scrollTop = 3000; fireEvent.scroll(box()); };
  return { c: r.container, box, scroll, refresh: async () => { r.rerender(page(source())); await act(async () => { await new Promise((x) => setTimeout(x, 30)); }); } };
}

describe.each(['entries', 'pictures'])('a turned list (%s)', (as) => {
  it('starts at its top', async () => {
    const { c, box, scroll } = await open(as);
    scroll();
    expect(box().scrollTop).toBe(3000);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(box().scrollTop).toBe(0);
    expect(c.querySelector('[data-pick="0"]')?.textContent).toContain('Person');
    scroll();
    fireEvent.change(screen.getByLabelText('Sort entries'), { target: { value: '-name' } });
    expect(box().scrollTop).toBe(0);
    scroll();
    fireEvent.change(c.querySelector('[data-role="l1-search"]') as HTMLElement, { target: { value: 'person' } });
    expect(box().scrollTop).toBe(0);
  });

  it('stays where it is through a refresh of the same list', async () => {
    const { box, scroll, refresh } = await open(as);
    scroll();
    await refresh();
    expect(box().scrollTop).toBe(3000);
  });
});
