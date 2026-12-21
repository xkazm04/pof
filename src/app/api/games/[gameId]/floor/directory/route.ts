/**
 * `GET /api/games/[gameId]/floor/directory` - `FloorDirectory`: the L2 index with every indexed row's name and picture
 * and the room titles, in one read (`@/lib/floor/read/l2/directory`), so the Desk names its peers without reading the
 * L1 of every room. Parsed against `FloorDirectorySchema` before it leaves (`serveFloor`).
 */
import type { NextRequest } from 'next/server';
import { FloorDirectorySchema } from '@/lib/floor/model/directory';
import { buildDirectory } from '@/lib/floor/read/l2/directory';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { found, serveFloor } from '@/lib/floor/read/serve';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  return serveFloor(gameId, 'directory', FloorDirectorySchema, (game) => found(buildDirectory(game)), { memo, req });
}
