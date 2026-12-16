/**
 * The games list as DATA (WP-H1) — the wire shape of `GET /api/games` and the client's way back to a `GameDef`.
 * Client-safe: no Node, no zod.
 *
 * Built-in games are listed from the pure registry; registered games are resolved by the server from their
 * `pof.game.json`. A registered game whose folder or manifest is missing or invalid is LISTED with `problem`
 * (never dropped, never thrown): the operator sees which registration broke and why.
 */
import { GAMES, isBuiltInGameId, REGISTERED_GAME_SHAPE } from './registry';
import type { GameDef, GameEngine, GameId } from './types';
import { BUILT_IN_GAME_IDS, isWellFormedGameId } from './types';

export type GameEngineKind = GameEngine['kind'];

/** The version a registered godot game that names none is recorded under (`GameEngine.godot.version` is required). */
export const UNSPECIFIED_ENGINE_VERSION = 'unspecified';

export interface GameSummary {
  id: GameId;
  title: string;
  /** `version` only for a godot engine (its `GameEngine` requires one). */
  engine: { kind: GameEngineKind; version?: string };
  /** The framework pack id from the manifest. OMIT = none declared (the built-ins). */
  framework?: string;
  builtIn: boolean;
  /** A registered game's folder (absolute). OMIT for a built-in. */
  root?: string;
  /** Why a registered game cannot be resolved (folder gone, manifest missing or invalid). OMIT = it resolves. */
  problem?: string;
}

export interface GamesList {
  games: GameSummary[];
}

/** POST /api/games body. */
export interface RegisterGameRequest {
  root: string;
}

export function summaryOf(game: GameDef, builtIn: boolean, root?: string): GameSummary {
  return {
    id: game.id,
    title: game.title,
    engine: game.engine.kind === 'godot' ? { kind: 'godot', version: game.engine.version } : { kind: game.engine.kind },
    ...(game.framework !== undefined ? { framework: game.framework } : {}),
    builtIn,
    ...(root !== undefined ? { root } : {}),
  };
}

/** The built-in games' summaries, in registry order. Pure. */
export function builtInSummaries(): GameSummary[] {
  return BUILT_IN_GAME_IDS.map((id) => summaryOf(GAMES[id], true));
}

const ENGINE_KINDS: readonly GameEngineKind[] = ['ue5', 'godot', 'web', 'story', 'undecided'];

/** Shape guard for one summary off the wire. */
export function isGameSummary(v: unknown): v is GameSummary {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  const engine = s.engine as Record<string, unknown> | null | undefined;
  return isWellFormedGameId(s.id) && typeof s.title === 'string' && typeof s.builtIn === 'boolean'
    && !!engine && typeof engine === 'object' && (ENGINE_KINDS as readonly unknown[]).includes(engine.kind)
    && (engine.version === undefined || typeof engine.version === 'string')
    && (s.framework === undefined || typeof s.framework === 'string')
    && (s.root === undefined || typeof s.root === 'string')
    && (s.problem === undefined || typeof s.problem === 'string');
}

export function isGamesList(v: unknown): v is GamesList {
  return !!v && typeof v === 'object' && Array.isArray((v as GamesList).games) && (v as GamesList).games.every(isGameSummary);
}

/**
 * The client's `GameDef` for a summary: a built-in's own def; for a registered game the def the server builds
 * (`toGameDef`: no pipelines, no canon profile, no rooms) with the engine root the summary carries.
 */
export function gameDefFromSummary(s: GameSummary): GameDef {
  if (isBuiltInGameId(s.id)) return GAMES[s.id];
  const root = s.root ?? null;
  const engine: GameEngine =
    s.engine.kind === 'godot' ? { kind: 'godot', version: s.engine.version ?? UNSPECIFIED_ENGINE_VERSION, root }
      : s.engine.kind === 'undecided' ? { kind: 'undecided' }
        : { kind: s.engine.kind, root };
  return {
    id: s.id,
    title: s.title,
    ...(s.framework !== undefined ? { framework: s.framework } : {}),
    canonProfiles: REGISTERED_GAME_SHAPE.canonProfiles,
    manifest: REGISTERED_GAME_SHAPE.manifest,
    engine,
  };
}
