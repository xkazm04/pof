/**
 * The games built into Poof, pure (no Node imports), so client and server resolve one identically. A game registered as
 * data (a folder holding `pof.game.json`) is resolved server-side (`registered/registeredGames.ts`: `resolveGame`) and
 * reaches the client as data (`GET /api/games`).
 *
 * `gtai` is settings for a real game (its folder, voices, art, nights, combat lab). `pof` is the sample behind the
 * Floor Plan's record pages: it has no folder, so no list offers it.
 */
import { DEFAULT_CANON_PROFILE } from '@/lib/games/canonProfiles';
import type { BuiltInGameId, GameDef, GameId } from './types';
import { BUILT_IN_GAME_IDS } from './types';
import { POF_GAME } from './pof';
import { GTAI_GAME } from './gtai';

export const GAMES: Readonly<Record<BuiltInGameId, GameDef>> = {
  pof: POF_GAME,
  gtai: GTAI_GAME,
};

/** Is `id` one of the games registered in code? */
export function isBuiltInGameId(id: unknown): id is BuiltInGameId {
  return typeof id === 'string' && (BUILT_IN_GAME_IDS as readonly string[]).includes(id);
}

/** A built-in game's definition, or null for any other id (a registered game resolves server-side: `resolveGame`). */
export function builtInGame(id: string | null | undefined): GameDef | null {
  return isBuiltInGameId(id) ? GAMES[id] : null;
}

/** A built-in game. Throws for anything else, so an unknown id never reads as some other game. */
export function getGame(id: string): GameDef {
  const game = builtInGame(id);
  if (!game) throw new Error(`Unknown game "${id}": built in are ${BUILT_IN_GAME_IDS.join(', ')} (a registered game resolves server-side: resolveGame)`);
  return game;
}

/**
 * The game whose world a stored record was made for. A record that names no world is the sample's; one that names a world
 * no game owns belongs to none (null), never quietly to the sample.
 */
export function gameOfRecord(record: { provenance?: { canonProfile?: string } }): BuiltInGameId | null {
  const profile = record.provenance?.canonProfile ?? DEFAULT_CANON_PROFILE;
  return BUILT_IN_GAME_IDS.find((g) => GAMES[g].canonProfiles?.includes(profile)) ?? null;
}

/** Why nothing of `id` can be run by Poof, in words a check can show. */
export function unboundReason(id: GameId): string {
  const engine = builtInGame(id)?.engine;
  if (engine?.kind === 'godot') return `game ${id} runs on Godot ${engine.version}: Poof starts no engine, it reads the game's build/evidence`;
  return `no engine project bound for game ${id}`;
}
