/**
 * `GET /api/games/[gameId]/floor/l1/[room]` - one room's collection (`FloorL1`, `src/lib/floor/model/l1.ts`): facets,
 * rows with coverage, info content, economy items. `null` when no source fills the room, whether the plan draws it
 * (the page shows the room's honest summary) or not (`FloorSource.l1` is `FloorL1 | null`). Parsed against
 * `FloorL1Schema` first.
 */
import type { NextRequest } from 'next/server';
import { FloorL1Schema } from '@/lib/floor/types';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { serveFloor } from '@/lib/floor/read/serve';
import { l1Build } from '@/lib/floor/read/l1';

type Ctx = { params: Promise<{ gameId: string; room: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId, room } = await ctx.params;
  return serveFloor(gameId, `L1 room ${room}`, FloorL1Schema, l1Build(room), { nullable: true, memo, req });
}
