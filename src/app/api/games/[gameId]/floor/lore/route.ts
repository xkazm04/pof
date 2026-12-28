/**
 * `GET /api/games/[gameId]/floor/lore` - the Codex / lore room (`FloorLore` = `pof.lore/1`), as an agent last wrote it
 * with `setLore`; `null` when no lore was written for the game yet (owner decision 5: the agent writes it). A stored
 * document that no longer parses is an error that says so (`read/lore.ts`), never served half-valid and never "none".
 * `?written=1` answers `{ lore, by, at }`: the agent's read back (`poof_status_get { part: "lore" }`).
 */
import type { NextRequest } from 'next/server';
import { withRoute } from '@/lib/api-utils';
import { FloorLoreSchema } from '@/lib/floor/types';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { serveFloor } from '@/lib/floor/read/serve';
import { loreBuild, WrittenLoreSchema, writtenLoreBuild } from '@/lib/floor/read/lore';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export const GET = withRoute(async (req: NextRequest, ctx: Ctx) => {
  const { gameId } = await ctx.params;
  if (new URL(req.url).searchParams.has('written')) {
    return serveFloor(gameId, 'lore as written', WrittenLoreSchema, writtenLoreBuild, { nullable: true, game: { snapshot: null }, memo, req });
  }
  return serveFloor(gameId, 'lore', FloorLoreSchema, loreBuild, { nullable: true, game: { snapshot: null }, memo, req });
}, 'Unable to read the lore');
