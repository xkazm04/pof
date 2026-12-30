import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

it('shows the record chosen on the coverage strip across a page boundary shifted by a damaged row', async () => {
  const target = 'Harbor Keeper';
  const collection: FloorL1 = {
    gameId: 'rtai',
    node: 'characters',
    title: 'Characters',
    kindHint: 'library',
    real: true,
    source: 'Character register',
    facets: [{ key: 'design', label: 'Design', source: 'real: Character register' }],
    rows: [
      ...Array.from({ length: 99 }, (_, i) => ({
        id: `guard-${i}`, name: `Guard ${i}`, coverage: { design: 'partial' as const },
      })),
      { id: 'harbor-keeper', name: target, coverage: { design: 'done' } },
      { id: 'damaged', name: 'Damaged record', unreadable: true, coverage: { design: 'unknown' } },
    ],
  };
  const source: FloorSource = { ...fixtureSource, l1: async () => ({ ok: true, data: collection }) };
  render(<RoomPage source={source} gameId="rtai" room="characters" onOpen={vi.fn()} onBack={vi.fn()} theme={null} />);

  const strip = await screen.findByRole('slider');
  expect(strip.getAttribute('aria-valuetext')).toContain(target);
  fireEvent.click(strip);

  expect(screen.queryByText(target, { selector: '[data-role="l1-table-row"] b' })).not.toBeNull();
});
