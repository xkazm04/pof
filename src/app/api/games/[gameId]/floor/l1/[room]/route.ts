/**
 * `GET /api/games/[gameId]/floor/l1/[room]` - one room's collection (`FloorL1`, `src/lib/floor/model/l1.ts`): facets,
 * rows with coverage, info content, economy items. `null` when the plan draws the room but no source fills it (the
 * page shows the room's honest summary); 404 for a room the plan does not know. Parsed against `FloorL1Schema` first.
 */
import type { NextRequest } from 'next/server';
import { FloorL1Schema } from '@/lib/floor/types';
import { serveFloor } from '@/lib/floor/read/serve';
import { l1Build } from '@/lib/floor/read/l1';

type Ctx = { params: Promise<{ gameId: string; room: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { gameId, room } = await ctx.params;
  return serveFloor(gameId, `L1 room ${room}`, FloorL1Schema, l1Build(room), { nullable: true });
}
