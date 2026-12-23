/**
 * `GET /api/games/[gameId]/floor/lore` - the Codex / lore room (`FloorLore` = `pof.lore/1`), as an agent last wrote it
 * with `setLore`; `null` when no lore was written for the game yet (owner decision 5: the agent writes it). A stored
 * document that no longer parses is an error that says so (`read/lore.ts`), never served half-valid and never "none".
 */
import type { NextRequest } from 'next/server';
import { FloorLoreSchema } from '@/lib/floor/types';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { serveFloor } from '@/lib/floor/read/serve';
import { loreBuild } from '@/lib/floor/read/lore';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  return serveFloor(gameId, 'lore', FloorLoreSchema, loreBuild, { nullable: true, game: { snapshot: null }, memo, req });
}
