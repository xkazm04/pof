/**
 * `GET /api/games/[gameId]/floor/story` - the Story map (`FloorStory`): every quest of the game, read from what the game
 * recorded (`read/story`); `null` when nobody has recorded a quest.
 */
import type { NextRequest } from 'next/server';
import { FloorStorySchema } from '@/lib/floor/model/story';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { serveFloor } from '@/lib/floor/read/serve';
import { storyBuild } from '@/lib/floor/read/story';

type Ctx = { params: Promise<{ gameId: string }> };
const memo = createFloorMemo();

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  return serveFloor(gameId, 'story', FloorStorySchema, storyBuild, { nullable: true, memo, req });
}
