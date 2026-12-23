/**
 * Server-only: gathers what the brief of a session thought needs and builds it (`thoughtBrief.ts`
 * `buildSessionBrief`). Undefined for a thought that does not exist or that Poof's own run works.
 */
import { defaultRecipe } from '@/lib/dispatch/recipes';
import { buildSessionBrief } from '@/lib/dispatch/thoughtBrief';
import { getRunState, getThought } from '@/lib/dispatch/thoughtStore';
import { placesOf, pofGameDir } from '@/lib/floor/read/places';
import { resolveGame } from '@/lib/games/registered/registeredGames';

export function sessionBrief(gameId: string, thoughtId: string): string | undefined {
  const thought = getThought(gameId, thoughtId);
  if (!thought || thought.worker !== 'session') return undefined;
  const game = resolveGame(gameId);
  return buildSessionBrief({
    gameId, gameTitle: game.ok ? game.data.title : gameId, thought,
    recipe: getRunState(gameId, thoughtId)?.recipe ?? null, defaultRecipe: defaultRecipe(thought.kind),
    gameRoot: placesOf(gameId).gameRoot ?? null, pofDir: pofGameDir(gameId),
  });
}
