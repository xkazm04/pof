import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ArtRoom } from '@/components/art/artRoom';
import type { ArtBoard, ArtRound } from '@/lib/games/art/artTypes';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('counts saved answers when all of them refer to removed pictures', async () => {
  const board: ArtBoard = {
    gameId: 'gtai', configured: true, problems: [],
    rounds: [{ round: 'concepts', images: 1 }],
  };
  const detail: ArtRound = {
    gameId: 'gtai', round: 'concepts', problems: [], unmatched: 2,
    images: [{ id: 'concepts__bridge', image: 'bridge', url: '/bridge.png' }],
  };
  vi.stubGlobal('fetch', async (url: string) => Response.json({
    success: true, data: url.includes('?round=') ? detail : board,
  }));

  render(<ArtRoom gameId="gtai" />);

  const round = within(await screen.findByTestId('art-round'));
  expect(round.getByText(/^2 recorded answers .* no longer in this folder\.$/i)).toBeTruthy();
  expect(round.queryByText(/no answers were recorded for this round/i)).toBeNull();
});
