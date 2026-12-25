/** The Hall's line about story holes, and an empty queue that does not say nothing waits. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import HallApp from '@/components/floor/hall/HallApp';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall } from '@/lib/floor/types';

afterEach(() => { cleanup(); window.localStorage.clear(); });

const fx = floorFixture('rtai');
const emptied = (holes?: FloorHall['holes']): FloorSource => ({
  ...fixtureSource,
  hall: async () => ({ ok: true, data: { ...fx.hall, decisions: [], explorations: [], voice: [], operations: [], ...(holes ? { holes } : {}) } }),
});
const show = (source: FloorSource) => {
  const onOpen = vi.fn();
  render(<HallApp source={source} gameId="rtai" onSelect={vi.fn()} onExit={vi.fn()} onOpen={onOpen} />);
  return onOpen;
};

describe('story holes in the Hall', () => {
  it('says that lore could not be read, and does not look finished', async () => {
    const source = emptied();
    const onOpen = show({ ...source, hall: async () => ({ ok: true, data: { ...fx.hall, decisions: [], explorations: [], voice: [], operations: [], loreUnread: true } }) });
    expect(await screen.findByText('The lore could not be read, so story holes are not known')).toBeTruthy();
    expect(screen.queryByText('Your queue is clear')).toBeNull();
    expect(screen.queryByText('All caught up')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'See why in the Lore room' }));
    expect(onOpen).toHaveBeenCalledWith('codex');
  });

  it('says how many need you, apart from those with an agent, and leads to the Lore room', async () => {
    const onOpen = show(emptied({ waiting: 3, withAgent: 1 }));
    expect(await screen.findByText('3 story holes need you. 1 more is with your agent')).toBeTruthy();
    expect(screen.queryByText('Your queue is clear')).toBeNull();
    expect(screen.queryByText('All caught up')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'See the holes in the Lore room' }));
    expect(onOpen).toHaveBeenCalledWith('codex');
  });

  it('opens the one hole that waits', async () => {
    const onOpen = show(emptied({ waiting: 1, withAgent: 0, only: 'g-boss' }));
    expect(await screen.findByText('1 story hole needs you')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Open it in the Lore room' }));
    expect(onOpen).toHaveBeenCalledWith('codex', 'hole', 'g-boss');
  });

  it('a hole with an agent does not wait, and without holes there is no line', async () => {
    show(emptied({ waiting: 0, withAgent: 2 }));
    expect(await screen.findByText('2 story holes are with your agent')).toBeTruthy();
    expect(screen.getByText('Your queue is clear')).toBeTruthy();
    cleanup();
    show(emptied());
    expect(await screen.findByText('Your queue is clear')).toBeTruthy();
    expect(document.querySelector('[data-role="hall-holes"]')).toBeNull();
  });
});
