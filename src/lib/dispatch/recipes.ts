/**
 * Server-only: where a thought's recipe comes from. Poof's defaults live in `standard/knowhow/recipes/<kind>.json`
 * (`pof.recipe/1`); a game's own fitted recipe in `<game root>/poof/recipes/<kind>.json`, which wins. The first thought
 * of a kind in a game has no game recipe: the agent fits the default (part 0) and approval saves it here.
 *
 * STUB (spark floor-plan-dispatch): the Director committed these signatures before the fan-out; WP4 builds them.
 */
import type { Recipe, ThoughtKind } from '@pof-std/contracts';
import { err, type Result } from '@/types/result';

/** Poof's default recipe for a kind (`other` has none: the agent plans it as part 0). */
export function defaultRecipe(_kind: ThoughtKind): Recipe | null {
  return null;
}

/** The game's own recipe for a kind, when it has one saved. */
export function gameRecipe(_gameId: string, _kind: ThoughtKind): Recipe | null {
  return null;
}

/** Save an approved fitted recipe in the game folder. */
export function saveGameRecipe(_gameId: string, _recipe: Recipe): Result<{ path: string }, string> {
  return err('recipes are not built yet');
}
