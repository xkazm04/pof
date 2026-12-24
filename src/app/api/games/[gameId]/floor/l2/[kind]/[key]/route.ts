/**
 * `GET /api/games/[gameId]/floor/l2/[kind]/[key]` - one `FloorL2` page (the Desk) of a kind in `L2_KINDS`
 * (`model/l2.ts`; the graphics page's key is `_game`). An unknown kind or key is 404. Parsed against
 * `FloorL2Schema` before it leaves (`serveFloor`).
 */
import type { NextRequest } from 'next/server';
import { FloorL2Schema } from '@/lib/floor/types';
import { buildL2Page } from '@/lib/floor/read/l2';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { found, serveFloor } from '@/lib/floor/read/serve';

type Ctx = { params: Promise<{ gameId: string; kind: string; key: string }> };
/** The pages somebody looks at and the ones beside them, not every record of every game. */
const memo = createFloorMemo(8_000_000);

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId, kind, key } = await ctx.params;
  return serveFloor(gameId, `L2 page ${kind}/${key}`, FloorL2Schema, (game) => found(buildL2Page(game, kind, key)), { memo, req });
}
