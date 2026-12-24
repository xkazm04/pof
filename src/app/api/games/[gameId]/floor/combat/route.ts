/**
 * `GET /api/games/[gameId]/floor/combat` - the Combat lab (`FloorCombat`): what the game's own test runs measured, read from its
 * result files (`read/combat`); `null` when the game has no test run and no test arena.
 */
import type { NextRequest } from 'next/server';
import { FloorCombatSchema } from '@/lib/floor/model/combat';
import { buildCombat } from '@/lib/floor/read/combat';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { found, serveFloor } from '@/lib/floor/read/serve';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  return serveFloor(gameId, 'combat', FloorCombatSchema, (game) => found(buildCombat(game)), { nullable: true, memo, req });
}
