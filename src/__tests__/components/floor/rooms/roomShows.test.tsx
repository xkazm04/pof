/** A row whose page shows a video or a 3D model says so in every view of its room, with a picture and without one. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

const askStill = vi.hoisted(() => vi.fn());
vi.mock('@/components/floor/media/model/still', () => ({ askStill }));
import RoomPage from '@/components/floor/rooms/RoomPage';

beforeEach(() => { askStill.mockReturnValue(() => undefined); });
afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); askStill.mockReset(); });

const base = floorFixture('rtai').l1.find((c) => c.node === 'characters') as FloorL1;
const LOOKS = [
  { image: 'captures/walk.mp4', shows: 'video' }, { image: 'art/figure.png', shows: 'model' }, { drawFrom: 'art/figure.glb', shows: 'model' }, { shows: 'model' }, {},
] as const;
const room: FloorL1 = { ...base, rows: base.rows.slice(0, LOOKS.length).map((r, i) => ({ ...r, image: undefined, ...LOOKS[i] })) as FloorL1['rows'] };
const source: FloorSource = {
  ...fixtureSource, l1: async (g, r) => (r === 'characters' ? { ok: true, data: room } : fixtureSource.l1(g, r)),
  mediaUrl: (_g, p, o) => `/m?path=${p}${o?.w ? `&w=${o.w}` : ''}`,
};
const open = async (as: string, role: string) => {
  window.history.replaceState(null, '', `/layout?v=cockpit&g=rtai&at=characters&list=characters&as=${as}`);
  const { container } = render(<RoomPage source={source} gameId="rtai" room="characters" onOpen={vi.fn()} onBack={vi.fn()} theme={null} />);
  await waitFor(() => expect(container.querySelectorAll(`[data-role="${role}"]`)).toHaveLength(LOOKS.length));
  await act(async () => {});
  return LOOKS.map((_, i) => container.querySelector(`[data-role="${role}"][data-key="${i}"]`) as HTMLElement);
};

describe('what a page shows, told by its row', () => {
  it('in the pictures: a mark on the picture, the word where there is none, and a model drawn by the page', async () => {
    const [video, pictured, drawn, bare, none] = await open('pictures', 'l1-picture');
    expect(video.querySelector('img')?.getAttribute('src')).toMatch(/walk\.mp4&w=\d+$/);
    expect(video.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Video');
    expect(pictured.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('3D model');
    expect(drawn.querySelector('[data-role="model-still"]')?.textContent).toBe('3D model');
    await waitFor(() => expect(askStill).toHaveBeenCalledTimes(1));
    expect(askStill.mock.calls[0][0]).toBe('art/figure.glb');
    expect(bare.textContent).toContain('3D model');
    expect(bare.textContent).not.toContain('No picture yet');
    expect(none.textContent).toContain('No picture yet');
  });
  it('on the cards', async () => {
    const [video, , drawn, bare, none] = await open('cards', 'l1-card');
    expect(video.querySelector('img')?.getAttribute('src')).toMatch(/&w=\d+$/);
    expect(drawn.querySelector('[data-role="model-still"]')).not.toBeNull();
    expect(bare.textContent).toContain('3D model');
    expect(none.textContent).toContain('No picture yet');
  });
  it('in the table: beside the name, and to a screen reader', async () => {
    const rows = await open('entries', 'l1-table-row');
    expect(rows.map((r) => /, (Video|3D model), /.exec(r.getAttribute('aria-label') ?? '')?.[1])).toEqual(['Video', '3D model', '3D model', '3D model', undefined]);
    expect(rows[0].querySelector('img')?.getAttribute('src')).toMatch(/walk\.mp4&w=\d+$/);
    expect(rows[2].querySelector('img')).toBeNull();
    expect(rows[2].querySelector('svg')).not.toBeNull();
  });
});
