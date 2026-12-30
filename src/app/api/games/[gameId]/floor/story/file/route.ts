/** `GET /api/games/[gameId]/floor/story/file?project=` - whether a story file that names `project` is this game's. */
import type { NextRequest } from 'next/server';
import { withRoute } from '@/lib/api-utils';
import { StoryFileSchema } from '@/lib/floor/model/storyPlay';
import { serveFloor } from '@/lib/floor/read/serve';
import { readStoryFile } from '@/lib/floor/read/story/play';
import { ok } from '@/types/result';

type Ctx = { params: Promise<{ gameId: string }> };

export const GET = withRoute(async (req: NextRequest, ctx: Ctx) => {
  const { gameId } = await ctx.params;
  const project = req.nextUrl.searchParams.get('project') ?? '';
  return serveFloor(gameId, 'story file', StoryFileSchema, (game) => ok(readStoryFile(game, project)));
}, 'Unable to read the story file');
