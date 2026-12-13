/**
 * Server-only: where a game's art-direction rounds are (spark game-cockpit, 2026-12-13). `GameDef.art.root`, relative
 * to the PoF repo root (`POF_GAMES_ROOT`, else cwd), with the env override `POF_GAME_ART_<ID>` (absolute or
 * repo-relative). A round is one sub-folder; its name is held to a safe alphabet before it is joined to a path.
 */
import path from 'node:path';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import type { GameDef, GameId } from '@/lib/games/types';

type Env = Readonly<Record<string, string | undefined>>;

export interface ArtDeps {
  env?: Env;
  repoRoot?: string;
}

export const artEnvVar = (id: GameId) => `POF_GAME_ART_${id.toUpperCase().replace(/-/g, '_')}`;

/** A round folder name: no separators, no `..`, no leading dot or underscore (those are tooling folders). */
export const ROUND_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const isRoundName = (s: string) => ROUND_NAME.test(s) && !s.includes('..');

export const ART_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;

/** Absolute art root, or `null` when the game declares none. */
export function artRootFor(game: GameDef, deps: ArtDeps = {}): string | null {
  const env = deps.env ?? process.env;
  const rel = env[artEnvVar(game.id)]?.trim() || game.art?.root;
  return rel ? path.resolve(deps.repoRoot ?? resolveGamesRoot(env), rel) : null;
}
