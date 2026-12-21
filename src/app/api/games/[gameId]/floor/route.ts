/**
 * `GET /api/games/[gameId]/floor` - the Floor Plan's L0 read model (`FloorL0`, `src/lib/floor/model/l0.ts`): the
 * derived area structure with the agent's `setStructure` override applied, honesty states, Hall figures.
 * Parsed against `FloorL0Schema` before it leaves (`serveFloor`); a failing parse is a 500, never a partial plan.
 */
import type { NextRequest } from 'next/server';
import { FloorL0Schema } from '@/lib/floor/types';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { serveFloor } from '@/lib/floor/read/serve';
import { l0Build } from '@/lib/floor/read/l0';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  return serveFloor(gameId, 'L0 plan', FloorL0Schema, l0Build, { memo, req });
}
