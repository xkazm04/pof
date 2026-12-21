/**
 * `GET /api/games/[gameId]/floor/theme` - the game's own Floor Plan theme (`pof.theme/1`, read from
 * `<gameRoot>/pof.theme.json` by `readGameTheme`), or `null` when the game has none (the universal theme). A broken
 * file answers 500 with its issues. Symbol art is served by `GET .../files/media?path=<art.dir>/<key>.webp`.
 */
import type { NextRequest } from 'next/server';
import { PofThemeSchema } from '@pof-std/contracts';
import { failed, found, serveFloor } from '@/lib/floor/read/serve';
import { artHeaders, readGameTheme } from '@/lib/floor/read/theme';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const { gameId } = await ctx.params;
  return serveFloor(gameId, 'theme', PofThemeSchema, (game) => {
    const theme = readGameTheme(game.root);
    return theme.ok ? found(theme.data) : failed(theme.error, 500);
  }, { nullable: true, game: { snapshot: null }, req, headers: () => artHeaders(gameId) });
}
