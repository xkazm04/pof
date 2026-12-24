/**
 * `GET /api/games/[gameId]/floor/combat` - the Combat lab (`FloorCombat`): what the game's own test runs measured, read from its
 * result files (`read/combat`); `null` when the game has no test run and no test arena.
 */
import type { NextRequest } from 'next/server';
import { FloorCombatSchema } from '@/lib/floor/model/combat';
import { buildCombat } from '@/lib/floor/read/combat';
import { primeCombat } from '@/lib/floor/read/combat/prime';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { found, serveFloor } from '@/lib/floor/read/serve';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  // Git is asked before the read, not inside it: the read records what it depended on only while it does not wait.
  await primeCombat(gameId);
  return serveFloor(gameId, 'combat', FloorCombatSchema, (game) => found(buildCombat(game)), { nullable: true, memo, req });
}
