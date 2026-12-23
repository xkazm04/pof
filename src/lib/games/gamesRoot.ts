/**
 * Server-only: the folder every repo-relative game path resolves against (`engine.root`, `studio.worktrees`,
 * `games/<id>/...`): `POF_GAMES_ROOT` when it is set (tests point it at a temp dir), else the running server's folder.
 */
export function resolveGamesRoot(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return env.POF_GAMES_ROOT || process.cwd();
}
