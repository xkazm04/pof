/**
 * `GET /api/games/[gameId]/floor/hall` - the Floor Plan's Hall read model (`FloorHall`, `@/lib/floor/types`): decisions,
 * Studio explorations, voice casting, operations and agents for one game (`@/lib/floor/read/hall`). Read-only; the
 * Hall writes through the existing doors (`status/actions`, `studio/submit`, `studio/handoff`). The model is parsed
 * against `FloorHallSchema` before it leaves (`serveFloor`); a failing parse is a 500, never a partial page.
 */
import type { NextRequest } from 'next/server';
import { FloorHallSchema } from '@/lib/floor/types';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { serveFloor, found } from '@/lib/floor/read/serve';
import { buildHall } from '@/lib/floor/read/hall';
import { planAreaIds } from '@/lib/floor/read/l0';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  return serveFloor(gameId, 'Hall', FloorHallSchema, (game) => found(buildHall(game, { areaIds: planAreaIds(game) })), { memo, req });
}
