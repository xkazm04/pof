/** A picture the game lost is said as such wherever a room draws it, never as one that was not made yet. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { ImageSheet } from '@/components/floor/rooms/sheets/RoomSheets';
import { indexRoom } from '@/components/floor/rooms/model/catalog';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });
const base = floorFixture('rtai').l1.find((c) => c.node === 'characters') as FloorL1;
const room: FloorL1 = { ...base, rows: base.rows.map((r, i) => ({ ...r, image: i ? '' : 'art/lost.png' })) };
const source: FloorSource = { ...fixtureSource, l1: async (g, r) => (r === 'characters' ? { ok: true, data: room } : fixtureSource.l1(g, r)) };

describe('a picture file that is gone', () => {
  it('on a card: not "No picture yet"', async () => {
    window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&at=characters&list=characters&as=cards');
    const { container: c } = render(<RoomPage source={source} gameId="rtai" room="characters" onOpen={vi.fn()} onBack={vi.fn()} theme={null} />);
    await waitFor(() => expect(c.querySelector('[data-role="l1-card"]')).not.toBeNull());
    await act(async () => {});
    const cards = [...c.querySelectorAll('[data-role="l1-card"]')], img = c.querySelector('[data-role="l1-card"] img[src*="lost"]') as HTMLElement;
    fireEvent.error(img);
    expect(cards.filter((x) => x.textContent?.includes('The file could not be read'))).toHaveLength(1);
    expect(cards.filter((x) => x.textContent?.includes('No picture yet'))).toHaveLength(cards.length - 1);
  });

  it('at size: it says so, and a picture that loads has its record\u2019s name', () => {
    const d = indexRoom(room).entries[0], { container: c } = render(<ImageSheet d={d} src="/lost.png" onClose={vi.fn()} />);
    const img = c.ownerDocument.querySelector('dialog img') as HTMLImageElement;
    expect(img.alt).toBe(d.name);
    fireEvent.error(img);
    expect(c.ownerDocument.querySelector('dialog')?.textContent).toContain('The picture file could not be read.');
  });
});
