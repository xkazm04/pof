/**
 * Server-only (fs + SQLite): the games Poof lists (`GET /api/games`), each real game once.
 *
 * A built-in game is settings for a folder (where its voices, art, nights and combat lab are), so it is listed only when
 * that folder is on disk and no registered game has it: `gtai` and the registered `rtai` are one game, listed as `rtai`.
 * An address naming the built-in id keeps working (`resolveGame`), listed or not.
 */
import { gameRootFor, type GameRootDeps } from './gameRoot';
import { builtInSummaries, summaryOf, type GameSummary } from './gameSummary';
import { listRegisteredGames, rootKey, type RegisteredGamesDeps } from './registered/registeredGames';

export type GameListDeps = RegisteredGamesDeps & Pick<GameRootDeps, 'exists'>;

/** The built-in games with a folder of their own, then every registered game (a broken one with its `problem`). */
export function listGameSummaries(deps: GameListDeps = {}): GameSummary[] {
  const registered = listRegisteredGames(deps).map((e): GameSummary => (e.ok
    ? summaryOf(e.registered.game, false, e.root)
    : { id: e.id, title: e.title ?? e.id, engine: { kind: 'undecided' }, builtIn: false, root: e.root, problem: e.problem }));
  const taken = new Set(registered.flatMap((g) => (g.root ? [rootKey(g.root)] : [])));
  const builtIn = builtInSummaries().filter((g) => {
    const root = gameRootFor(g.id, { env: deps.env, exists: deps.exists, repoRoot: deps.repoRoot });
    return root !== null && !taken.has(rootKey(root));
  });
  return [...builtIn, ...registered];
}
