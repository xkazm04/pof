import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/games/[gameId]/art/route';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { PNG } from '@/__tests__/games/nights/nightsFixture';
import type { ArtBoard, ArtRound } from '@/lib/games/art/artTypes';
import type { ApiResponse } from '@/types/api';

afterEach(() => vi.unstubAllEnvs());

it('opens a listed art round when the art folder was configured through the environment', async () => {
  const root = makeTempDir('art-override-');
  fs.mkdirSync(path.join(root, 'concepts'));
  fs.writeFileSync(path.join(root, 'concepts', 'bridge.png'), PNG);
  vi.stubEnv('POF_GAME_ART_POF', root);

  const url = new URL('http://localhost/api/games/pof/art');
  const get = () => GET(new NextRequest(url), { params: Promise.resolve({ gameId: 'pof' }) });
  const board: ApiResponse<ArtBoard> = await (await get()).json();
  expect(board).toMatchObject({
    success: true,
    data: { rounds: expect.arrayContaining([expect.objectContaining({ round: 'concepts' })]) },
  });

  url.searchParams.set('round', 'concepts');
  const detail: ApiResponse<ArtRound> = await (await get()).json();
  expect(detail).toMatchObject({
    success: true,
    data: { images: expect.arrayContaining([expect.objectContaining({ image: 'bridge' })]) },
  });
});
