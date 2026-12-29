/**
 * Server-only (fs): the folder of a game's OWN repo — where its `build/evidence/` lives
 * (spark gtai-phase-2, WP2; registered games WP-H1). Never import this into a client component.
 *
 * Resolution:
 *  1. `POF_GAME_ROOT_<ID>` (id uppercased, `-` → `_`) wins when set, for a built-in AND a registered game. It is
 *     authoritative: a set value that does not resolve to a directory returns `null`, never falls back (a typo must not
 *     silently grade a different checkout). A registered game's manifest is then read from that folder too.
 *  2. A built-in game: a godot game's `engine.root`, resolved against the PoF repo root
 *     (`resolveGamesRoot`: `POF_GAMES_ROOT`, else `process.cwd()`), or the first directory in `engine.otherRoots`.
 *  3. A registered game (any engine kind): the absolute folder it was registered from (`registered_games.root`),
 *     when it resolves to a directory.
 *  4. Otherwise `null` = unbound; callers DEFER with `noGameRootReason(id)`.
 *
 * Every reader of a game's own files resolves its folder here.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { GameId } from './types';
import { getGame, isBuiltInGameId } from './registry';
import { resolveGamesRoot } from './gamesRoot';
import { registeredRootOf } from './registered/registeredGames';
import { gameRootEnvVar } from './registered/gameFolder';

type Env = Readonly<Record<string, string | undefined>>;

export interface GameRootDeps {
  env?: Env;
  /** Whether the path resolves to a directory. */
  exists?: (p: string) => boolean;
  /** The PoF repo root `engine.root` is resolved against. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
  /** A registered game's folder from the table, or null. Default `registeredRootOf` (the shared DB). */
  registeredRoot?: (id: GameId) => string | null;
}

export { gameRootEnvVar };

function isDirectory(p: string): boolean {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

export function gameRootFor(id: GameId, deps: GameRootDeps = {}): string | null {
  const env = deps.env ?? process.env;
  const isDir = deps.exists ?? isDirectory;
  const override = env[gameRootEnvVar(id)]?.trim();
  if (override) return isDir(override) ? path.resolve(override) : null;
  const builtIn = isBuiltInGameId(id) ? getGame(id) : null;
  if (builtIn) {
    const { engine } = builtIn;
    if (engine.kind !== 'godot' || engine.root === null) return null;
    const base = deps.repoRoot ?? resolveGamesRoot(env);
    return [engine.root, ...(engine.otherRoots ?? [])].map((r) => path.resolve(base, r)).find(isDir) ?? null;
  }
  const registered = (deps.registeredRoot ?? ((g: GameId) => registeredRootOf(g)))(id);
  if (registered === null) return null;
  return isDir(registered) ? path.resolve(registered) : null;
}

/** Why `gameRootFor(id)` is null, naming the env var and the declared (or registered) root. */
export function noGameRootReason(id: GameId, env: Env = process.env, deps: Pick<GameRootDeps, 'registeredRoot'> = {}): string {
  const v = gameRootEnvVar(id);
  const builtIn = isBuiltInGameId(id) ? getGame(id) : null;
  const override = env[v]?.trim();
  if (!builtIn) {
    if (override) return `no game root for ${id}: ${v}=${override} does not resolve to a directory`;
    const registered = (deps.registeredRoot ?? ((g: GameId) => registeredRootOf(g)))(id);
    return registered === null
      ? `no game root for ${id}: ${v} is unset and ${id} is not a registered game`
      : `no game root for ${id}: ${v} is unset and the registered path ${registered} does not resolve to a directory`;
  }
  const { engine } = builtIn;
  const label = engine.kind === 'godot' ? ` (Godot ${engine.version})` : '';
  if (override) return `no game root for ${id}${label}: ${v}=${override} does not resolve to a directory`;
  const declared = engine.kind === 'godot' && engine.root !== null
    ? `engine.root ${[engine.root, ...(engine.otherRoots ?? [])].join(' or ')} does not resolve to a directory`
    : 'no engine.root is declared';
  return `no game root for ${id}${label}: ${v} is unset and ${declared}`;
}
