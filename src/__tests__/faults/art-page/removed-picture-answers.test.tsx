import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ArtRoom } from '@/components/art/artRoom';
import type { ArtBoard, ArtRound } from '@/lib/games/art/artTypes';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('does not tell the owner a round went unanswered when saved answers refer to removed pictures', async () => {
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

  const round = await screen.findByTestId('art-round');
  expect(round.textContent).toMatch(/\b2\b.*(?:answers|verdicts)|(?:answers|verdicts).*\b2\b/i);
  expect(round.textContent).not.toMatch(/no answers were recorded for this round/i);
});
