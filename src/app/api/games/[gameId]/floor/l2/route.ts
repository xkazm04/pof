/**
 * `GET /api/games/[gameId]/floor/l2` - `FloorL2Index`: which L2 pages each L1 row opens, `index[node][rowId]` ->
 * `[{ kind, key }]` (`@/lib/floor/read/l2`). Parsed against `FloorL2IndexSchema` before it leaves (`serveFloor`).
 */
import type { NextRequest } from 'next/server';
import { FloorL2IndexSchema } from '@/lib/floor/types';
import { buildL2Index } from '@/lib/floor/read/l2';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { found, serveFloor } from '@/lib/floor/read/serve';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  return serveFloor(gameId, 'L2 index', FloorL2IndexSchema, (game) => found(buildL2Index(game)), { memo, req });
}
