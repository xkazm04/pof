/** `GET /api/games/[gameId]/floor/story/play/[jobId]` - a finished walk of this game's story, as leads on the board. */
import type { NextRequest } from 'next/server';
import { StoryPlaySchema } from '@/lib/floor/model/storyPlay';
import { serveFloor } from '@/lib/floor/read/serve';
import { readPlay } from '@/lib/floor/read/story/play';

type Ctx = { params: Promise<{ gameId: string; jobId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { gameId, jobId } = await ctx.params;
  return serveFloor(gameId, 'story play', StoryPlaySchema, (game) => readPlay(game, jobId));
}
