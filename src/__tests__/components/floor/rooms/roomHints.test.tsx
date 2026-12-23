/** A room explains itself through its own pointer hint, once. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { FIXTURE_GAME_IDS } from '@/lib/floor/fixtures';

afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); });

describe('hints', () => {
  it('no room answers a rest of the pointer twice: the page\u2019s own hint, never the browser\u2019s', async () => {
    for (const g of FIXTURE_GAME_IDS) for (const room of ['quests', 'characters', 'items', 'enemies']) {
      const { container: c } = render(<RoomPage source={fixtureSource} gameId={g} room={room} onOpen={vi.fn()} onBack={vi.fn()} onRoom={vi.fn()} theme={null} />);
      await waitFor(() => expect(c.querySelector('[data-role="l1-mast"], [data-testid="room-empty"]')).not.toBeNull());
      await act(async () => {});
      expect([...c.querySelectorAll('[title]')].map((x) => `${g}/${room}: ${x.getAttribute('title')}`)).toEqual([]);
      cleanup();
    }
  });

  it('the way back keeps its name on a phone, where its words are hidden', async () => {
    const { container: c } = render(<RoomPage source={fixtureSource} gameId="rtai" room="characters" onOpen={vi.fn()} onBack={vi.fn()} onRoom={vi.fn()} theme={null} />);
    await waitFor(() => expect(c.querySelector('[data-role="l1-rail"]')).not.toBeNull());
    expect(readFileSync('src/components/floor/rooms/rail/rail.module.css', 'utf8')).toMatch(/\.back span \{ display: none; \}/);
    expect(c.querySelector('[data-role="l1-rail"] button')?.getAttribute('aria-label')).toBe('Back to the Floor Plan');
  });

  it('comes to the keyboard as it comes to the pointer, and leaves with the focus', async () => {
    const { container: c } = render(<RoomPage source={fixtureSource} gameId="rtai" room="characters" onOpen={vi.fn()} onBack={vi.fn()} onRoom={vi.fn()} theme={null} />);
    await waitFor(() => expect(c.querySelector('[data-role="l1-next-gap"]')).not.toBeNull());
    const gap = c.querySelector<HTMLElement>('[data-role="l1-next-gap"]') as HTMLElement, tip = () => c.querySelector<HTMLElement>('[role="tooltip"]') as HTMLElement;
    expect(tip().hidden).toBe(true);
    act(() => { fireEvent.keyDown(document.body, { key: 'Tab' }); gap.focus(); });
    expect(tip().hidden).toBe(false);
    expect(tip().textContent).toBe(gap.dataset.hint);
    act(() => gap.blur());
    expect(tip().hidden).toBe(true);
  });
});
