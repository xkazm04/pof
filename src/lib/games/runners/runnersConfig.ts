/**
 * Server-only: where a game's lane runner roots and masters folder are. Config, never hard-coded in a reader:
 * the game's manifest (`GameDef.runners`, paths relative to the PoF repo root) with env overrides
 * `POF_GAME_RUNNER_ROOTS_<ID>` (`;`-separated, absolute or repo-relative) and `POF_GAME_MASTERS_<ID>`.
 * A path that is not on disk is dropped from `masters` (no frames) but kept in `roots` (the board says the root is
 * unreadable instead of silently showing fewer lanes). When the manifest alone names the roots and NONE of them is
 * on disk, the newest 3 night roots the game's `nights.glob` discovers stand in (spark game-cockpit, 2026-12-13).
 */
import fs from 'node:fs';
import path from 'node:path';
import { getGame } from '@/lib/games/registry';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import { nightsConfigFor } from '@/lib/games/nights/nightsConfig';
import type { GameId } from '@/lib/games/types';

/** How many discovered night roots stand in when every declared runner root is gone. */
export const NIGHT_FALLBACK_ROOTS = 3;

type Env = Readonly<Record<string, string | undefined>>;

export interface RunnersConfig {
  roots: string[];
  masters?: string;
}

const envKey = (id: GameId) => id.toUpperCase().replace(/-/g, '_');
export const runnerRootsEnvVar = (id: GameId) => `POF_GAME_RUNNER_ROOTS_${envKey(id)}`;
export const mastersEnvVar = (id: GameId) => `POF_GAME_MASTERS_${envKey(id)}`;

/** `null` = the game declares no runners (and no env override names any). */
export function runnersConfigFor(id: GameId, deps: { env?: Env; repoRoot?: string; exists?: (p: string) => boolean } = {}): RunnersConfig | null {
  const env = deps.env ?? process.env;
  const exists = deps.exists ?? fs.existsSync;
  const base = deps.repoRoot ?? resolveGamesRoot(env);
  const declared = getGame(id).runners;
  const rootsEnv = env[runnerRootsEnvVar(id)]?.trim();
  const mastersEnv = env[mastersEnvVar(id)]?.trim();
  const rootList = rootsEnv ? rootsEnv.split(';').map((s) => s.trim()).filter(Boolean) : declared ? [...declared.roots] : [];
  const mastersRel = mastersEnv || declared?.masters;
  if (rootList.length === 0 && !mastersRel) return null;
  const masters = mastersRel ? path.resolve(base, mastersRel) : undefined;
  let roots = rootList.map((r) => path.resolve(base, r));
  // Dead-root fallback (spark game-cockpit): when nothing named the roots but the manifest, and not one declared
  // root is on disk, the newest NIGHT_FALLBACK_ROOTS night roots the game's nights glob discovers stand in.
  if (!rootsEnv && declared && !roots.some((r) => exists(r))) {
    const nights = nightsConfigFor(getGame(id), { env, repoRoot: base });
    if (nights?.ok && nights.roots.length > 0) roots = nights.roots.slice(0, NIGHT_FALLBACK_ROOTS).map((r) => r.root);
  }
  return {
    roots,
    ...(masters && exists(masters) ? { masters } : {}),
  };
}
