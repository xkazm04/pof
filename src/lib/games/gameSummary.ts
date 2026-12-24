/**
 * The games list as DATA (WP-H1) — the wire shape of `GET /api/games`.
 * Client-safe: no Node, no zod.
 *
 * Built-in games are listed from the pure registry; registered games are resolved by the server from their
 * `pof.game.json`. A registered game whose folder or manifest is missing or invalid is LISTED with `problem`
 * (never dropped, never thrown): the operator sees which registration broke and why.
 */
import { GAMES } from './registry';
import type { GameDef, GameEngine, GameId } from './types';
import { BUILT_IN_GAME_IDS, isWellFormedGameId } from './types';

export type GameEngineKind = GameEngine['kind'];

/** The version a registered godot game that names none is recorded under (`GameEngine.godot.version` is required). */
export const UNSPECIFIED_ENGINE_VERSION = 'unspecified';

export interface GameSummary {
  id: GameId;
  title: string;
  /** `version` only for a godot engine (its `GameEngine` requires one), `name` only for an `other` one. */
  engine: { kind: GameEngineKind; version?: string; name?: string };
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

/** PATCH /api/games body (the owner's click only): read game `id` from `root`. Without `confirm` nothing changes. */
export interface MoveGameRequest {
  root: string;
  id?: GameId;
  confirm?: boolean;
}

export interface MoveGameOutcome {
  id: GameId;
  from: string;
  to: string;
  moved: boolean;
  /** Poof already reads the game from that folder. */
  same?: boolean;
  /** What happens, or would, in words for the owner. */
  says: string;
  game?: GameSummary;
}

export function summaryOf(game: GameDef, builtIn: boolean, root?: string): GameSummary {
  return {
    id: game.id,
    title: game.title,
    engine: game.engine.kind === 'godot' ? { kind: 'godot', version: game.engine.version }
      : game.engine.kind === 'other' ? { kind: 'other', name: game.engine.name } : { kind: game.engine.kind },
    ...(game.framework !== undefined ? { framework: game.framework } : {}),
    builtIn,
    ...(root !== undefined ? { root } : {}),
  };
}

/** The built-in games' summaries, in registry order. Pure. */
export function builtInSummaries(): GameSummary[] {
  return BUILT_IN_GAME_IDS.map((id) => summaryOf(GAMES[id], true));
}

const ENGINE_KINDS: readonly GameEngineKind[] = ['ue5', 'unity', 'godot', 'web', 'story', 'other', 'undecided'];

const ENGINE_WORD: Readonly<Record<GameEngineKind, string>> = {
  ue5: 'UE5', unity: 'Unity', godot: 'Godot', web: 'Web', story: 'Story', other: 'Own engine', undecided: 'No engine yet',
};
/** The engine as the pages name it. */
export const engineWord = (e: GameSummary['engine']): string => e.name ?? ENGINE_WORD[e.kind];

/** Shape guard for one summary off the wire. */
export function isGameSummary(v: unknown): v is GameSummary {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  const engine = s.engine as Record<string, unknown> | null | undefined;
  return isWellFormedGameId(s.id) && typeof s.title === 'string' && typeof s.builtIn === 'boolean'
    && !!engine && typeof engine === 'object' && (ENGINE_KINDS as readonly unknown[]).includes(engine.kind)
    && (engine.version === undefined || typeof engine.version === 'string')
    && (engine.name === undefined || typeof engine.name === 'string')
    && (s.framework === undefined || typeof s.framework === 'string')
    && (s.root === undefined || typeof s.root === 'string')
    && (s.problem === undefined || typeof s.problem === 'string');
}

export function isGamesList(v: unknown): v is GamesList {
  return !!v && typeof v === 'object' && Array.isArray((v as GamesList).games) && (v as GamesList).games.every(isGameSummary);
}
