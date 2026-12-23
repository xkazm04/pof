/**
 * The game registry — pure (no Node imports), so client and server resolve a game identically.
 * An UNKNOWN game id or an UNMAPPED canon profile throws: silently resolving either to PoF would
 * put one game's entities on another game's board and nothing would say so (the same rule as
 * `rulesForProfile`).
 *
 * This file knows the BUILT-IN games only (`pof`, `gtai`). A game registered as data (a folder holding
 * `pof.game.json`, WP-H1) is resolved server-side (`registered/registeredGames.ts`: `resolveGame`) and reaches the
 * client as data (`GET /api/games`). The id-taking helpers below that a view calls with the ACTIVE game
 * (`catalogsForGame`, `gamePipelineRows` via `scope.ts`, `authoringProfileOrNull`) answer for a well-formed
 * registered id by `REGISTERED_GAME_SHAPE`: a registered game declares no canon profile and no pipelines yet.
 */
import { DEFAULT_CANON_PROFILE } from '@/lib/games/canonProfiles';
import type { BuiltInGameId, GameCatalogSplit, GameDef, GameId } from './types';
import { BUILT_IN_GAME_IDS, isWellFormedGameId } from './types';
import { POF_GAME } from './pof';
import { GTAI_GAME } from './gtai';

export const DEFAULT_GAME: BuiltInGameId = 'pof';

export const GAMES: Readonly<Record<BuiltInGameId, GameDef>> = {
  pof: POF_GAME,
  gtai: GTAI_GAME,
};

/** Is `id` one of the games registered in code? */
export function isBuiltInGameId(id: unknown): id is BuiltInGameId {
  return typeof id === 'string' && (BUILT_IN_GAME_IDS as readonly string[]).includes(id);
}

/**
 * Kept with its pre-WP-H1 meaning: a BUILT-IN game id. A route or store that must also accept a registered game
 * validates the spelling (`isWellFormedGameId`) and resolves it server-side (`resolveGame`).
 */
export function isGameId(id: unknown): id is BuiltInGameId {
  return isBuiltInGameId(id);
}

/** The built-in game `id`, or null. Never throws. */
export function builtInGame(id: string | null | undefined): GameDef | null {
  return isBuiltInGameId(id) ? GAMES[id] : null;
}

/** A built-in game. Throws for anything else — a registered game resolves server-side (`resolveGame`). */
export function getGame(id: string): GameDef {
  if (!isBuiltInGameId(id)) {
    throw new Error(`Unknown game "${id}" — built-in: ${BUILT_IN_GAME_IDS.join(', ')} (a registered game resolves server-side: resolveGame)`);
  }
  return GAMES[id];
}

/**
 * What every registered game declares about canon and pipelines today: nothing (`toGameDef` builds exactly this;
 * `registeredGames.test.ts` pins the two together). Used by the pure helpers for a well-formed non-built-in id.
 */
export const REGISTERED_GAME_SHAPE: Pick<GameDef, 'canonProfiles' | 'manifest'> = { canonProfiles: [], manifest: [] };

/** The canon + manifest shape of `id`: a built-in's own, `REGISTERED_GAME_SHAPE` for a well-formed other id. Throws for a malformed id. */
export function gameShapeOf(id: GameId): Pick<GameDef, 'canonProfiles' | 'manifest'> {
  if (isBuiltInGameId(id)) return GAMES[id];
  if (isWellFormedGameId(id)) return REGISTERED_GAME_SHAPE;
  throw new Error(`Unknown game "${id}" — not a built-in id and not a well-formed game id`);
}

/**
 * The game owning a canon profile. Only a built-in game can own one: a registered game declares no canon profile,
 * so an entity can never derive to it (and an unmapped profile still throws).
 */
export function gameOfProfile(profileId: string): BuiltInGameId {
  for (const g of BUILT_IN_GAME_IDS) if (GAMES[g].canonProfiles.includes(profileId)) return g;
  throw new Error(`Canon profile "${profileId}" belongs to no registered game — add it to a GameDef.canonProfiles`);
}

/** The game an entity belongs to, derived from its canon profile (code seeds carry none → PoF). */
export function gameOfEntity(entity: { provenance?: { canonProfile?: string } } | null | undefined): BuiltInGameId {
  return gameOfProfile(entity?.provenance?.canonProfile ?? DEFAULT_CANON_PROFILE);
}

/** The profile a game's NEW entities are authored under, or null for a game that declares none (a registered game). */
export function authoringProfileOrNull(id: GameId): string | null {
  return gameShapeOf(id).canonProfiles[0] ?? null;
}

/** The profile a game's NEW entities are authored under. Throws for a game with no canon profile (a registered game). */
export function authoringProfileOf(id: GameId): string {
  const profile = authoringProfileOrNull(id);
  if (profile === null) throw new Error(`Game "${id}" declares no canon profile, so it has no authoring profile yet`);
  return profile;
}

/** Why nothing of `id` (a built-in game) can be run by Poof, in words a check can show. */
export function unboundReason(id: GameId): string {
  const { engine } = getGame(id);
  if (engine.kind === 'godot') return `game ${id} runs on Godot ${engine.version}: PoF's engine bridge is UE-only (no Godot adapter yet for the runtime tiers; L2 reads the game's build/evidence)`;
  return `no engine project bound for game ${id}`;
}

/** Split the registered pipelines by a game's manifest. A registered game (empty manifest) uses none of them. */
export function catalogsForGame(id: GameId, registered: readonly string[]): GameCatalogSplit {
  const game = gameShapeOf(id);
  if (game.manifest === 'all') return { inManifest: [...registered], offManifest: [], planned: [] };
  const known = new Set(registered);
  const inManifest = game.manifest.filter((e) => e.fit !== 'planned' && known.has(e.catalogId)).map((e) => e.catalogId);
  const used = new Set(inManifest);
  return {
    inManifest,
    offManifest: registered.filter((c) => !used.has(c)),
    planned: game.manifest.filter((e) => e.fit === 'planned'),
  };
}
