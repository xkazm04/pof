import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import RoomPage from '@/components/floor/rooms/RoomPage';

afterEach(cleanup);

it('offers a retry when a refresh fails after the room had no collection', async () => {
  const page = (source: FloorSource) => (
    <RoomPage source={source} gameId="rtai" room="controls" onOpen={vi.fn()} onBack={vi.fn()} theme={null} />
  );
  const { rerender } = render(page({ ...fixtureSource, l1: async () => ({ ok: true, data: null }) }));
  await screen.findByTestId('room-empty');

  const error = 'The room reader timed out';
  await act(async () => {
    rerender(page({ ...fixtureSource, l1: async () => ({ ok: false, error }) }));
  });

  expect(screen.queryByText(/could not be read|read failed|timed out/i)).not.toBeNull();
  expect(screen.getByRole('button', { name: /try again|retry/i })).not.toBeNull();
});
