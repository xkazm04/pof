/**
 * Server-only: which engine project a game's acceptance reads. Kept out of the pure registry
 * because `resolveUeRoot` (owned here; `ueStaticCheckers` re-exports it) is filesystem/env-backed (fs
 * is reached lazily through `@/lib/server-node-modules`, so importing this module never drags
 * `node:fs` into a client chunk).
 *
 * - `pof` → the existing chain (`POF_UE_ROOT` env, else the default PoF UE project).
 * - (a godot game's OWN repo root is `gameRootFor` in `gameRoot.ts`; only the Godot evidence adapter reads it)
 * - a game whose engine is `undecided` or non-UE (`godot`), or `ue5` with `root: null` other than pof → `null` =
 *   "no engine project bound"; callers DEFER with `unboundReason(id)`, never fail and never fall back
 *   to PoF's project (that would grade one game against another's engine tree).
 * - a `ue5` game with a root → that root when it exists on disk, else `null` (unbound, not PoF's).
 *
 * Wired into the L2 static sweep (`staticVerify.ts`: `verifyStaticAll` + `staticVerdictFor`).
 */
import type { GameId } from './types';
import { DEFAULT_GAME, getGame } from './registry';
import { serverModules } from '@/lib/server-node-modules';

/**
 * PoF's own UE project root: `POF_UE_ROOT` env, else the Unreal Launcher default folder (server-only, lazy fs). A set
 * value that is not on disk is null, never the default: a typo must not grade a different tree (the `gameRootFor` rule).
 */
export function resolveUeRoot(): string | null {
  const { fs } = serverModules();
  const env = process.env.POF_UE_ROOT?.trim();
  if (env) return fs.existsSync(env) ? env : null;
  // No per-user literal: the Unreal Launcher's default project folder under the CURRENT user's home.
  // Anywhere else, set POF_UE_ROOT (a null here is reported by the callers as "UE root not found").
  const { path } = serverModules();
  const home = process.env.USERPROFILE || process.env.HOME;
  if (!home) return null;
  const fallback = path.join(home, 'Documents', 'Unreal Projects', 'PoF');
  return fs.existsSync(fallback) ? fallback : null;
}

/** Whether a configured engine-project root exists on disk (server-only, same lazy fs as the checkers). */
export function ueRootExists(root: string): boolean {
  return serverModules().fs.existsSync(root);
}

export function ueRootForGame(id: GameId): string | null {
  if (id === DEFAULT_GAME) return resolveUeRoot();
  const { engine } = getGame(id);
  if (engine.kind !== 'ue5' || engine.root === null) return null;
  return ueRootExists(engine.root) ? engine.root : null;
}

export function unboundReason(id: GameId): string {
  const { engine } = getGame(id);
  if (engine.kind === 'godot') return `game ${id} runs on Godot ${engine.version}: PoF's engine bridge is UE-only (no Godot adapter yet for the runtime tiers; L2 reads the game's build/evidence)`;
  return `no engine project bound for game ${id}`;
}
