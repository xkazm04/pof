/**
 * Server-only (fs): the folder of a game's OWN repo — where its `build/evidence/` lives
 * (spark gtai-phase-2, WP2; registered games WP-H1). Never import this into a client component.
 *
 * Resolution:
 *  1. `POF_GAME_ROOT_<ID>` (id uppercased, `-` → `_`) wins when set, for a built-in AND a registered game. It is
 *     authoritative: a set value that is not on disk resolves to `null`, never falls back (a typo must not
 *     silently grade a different checkout).
 *  2. A built-in game: a godot game's `engine.root`, resolved against the PoF repo root
 *     (`resolveGamesRoot`: `POF_GAMES_ROOT`, else `process.cwd()`), or the first of `engine.otherRoots`, when it exists on disk.
 *  3. A registered game (any engine kind): the absolute folder it was registered from (`registered_games.root`),
 *     when it exists on disk.
 *  4. Otherwise `null` = unbound; callers DEFER with `noGameRootReason(id)`.
 *
 * Built-in UE games keep `ueRootForGame` (`ueBinding.ts`); this resolver is the evidence adapters' binding.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { GameId } from './types';
import { getGame, isBuiltInGameId } from './registry';
import { resolveGamesRoot } from './gamesRoot';
import { registeredRootOf } from './registered/registeredGames';

type Env = Readonly<Record<string, string | undefined>>;

export interface GameRootDeps {
  env?: Env;
  exists?: (p: string) => boolean;
  /** The PoF repo root `engine.root` is resolved against. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
  /** A registered game's folder from the table, or null. Default `registeredRootOf` (the shared DB). */
  registeredRoot?: (id: GameId) => string | null;
}

/** `POF_GAME_ROOT_GTAI` for `gtai`. */
export function gameRootEnvVar(id: GameId): string {
  return `POF_GAME_ROOT_${id.toUpperCase().replace(/-/g, '_')}`;
}

export function gameRootFor(id: GameId, deps: GameRootDeps = {}): string | null {
  const env = deps.env ?? process.env;
  const exists = deps.exists ?? fs.existsSync;
  const override = env[gameRootEnvVar(id)]?.trim();
  if (override) return exists(override) ? path.resolve(override) : null;
  const builtIn = isBuiltInGameId(id) ? getGame(id) : null;
  if (builtIn) {
    const { engine } = builtIn;
    if (engine.kind !== 'godot' || engine.root === null) return null;
    const base = deps.repoRoot ?? resolveGamesRoot(env);
    return [engine.root, ...(engine.otherRoots ?? [])].map((r) => path.resolve(base, r)).find((p) => exists(p)) ?? null;
  }
  const registered = (deps.registeredRoot ?? ((g: GameId) => registeredRootOf(g)))(id);
  if (registered === null) return null;
  return exists(registered) ? path.resolve(registered) : null;
}

/** Why `gameRootFor(id)` is null, naming the env var and the declared (or registered) root. */
export function noGameRootReason(id: GameId, env: Env = process.env, deps: Pick<GameRootDeps, 'registeredRoot'> = {}): string {
  const v = gameRootEnvVar(id);
  const builtIn = isBuiltInGameId(id) ? getGame(id) : null;
  const override = env[v]?.trim();
  if (!builtIn) {
    if (override) return `no game root for ${id}: ${v}=${override} is not on disk`;
    const registered = (deps.registeredRoot ?? ((g: GameId) => registeredRootOf(g)))(id);
    return registered === null
      ? `no game root for ${id}: ${v} is unset and ${id} is not a registered game`
      : `no game root for ${id}: ${v} is unset and the registered folder ${registered} is not on disk`;
  }
  const { engine } = builtIn;
  const label = engine.kind === 'godot' ? ` (Godot ${engine.version})` : '';
  if (override) return `no game root for ${id}${label}: ${v}=${override} is not on disk`;
  const declared = engine.kind === 'godot' && engine.root !== null
    ? `engine.root ${[engine.root, ...(engine.otherRoots ?? [])].join(' or ')} is not on disk`
    : 'no engine.root is declared';
  return `no game root for ${id}${label}: ${v} is unset and ${declared}`;
}
