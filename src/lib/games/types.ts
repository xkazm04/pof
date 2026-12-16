/**
 * GAMES — the workspace axis PoF was missing (spark gtai-uprising-project, 2026-11-01).
 *
 * A game is a workspace that owns canon profiles, a pipeline manifest and an engine binding. Two are
 * registered in code (`pof`, `gtai`); any other is registered as DATA (a folder with `pof.game.json`, WP-H1)
 * and resolved server-side (`src/lib/games/registered/`). Nothing stores a game id on an entity or artifact: the game is DERIVED from the
 * entity's canon profile (`gameOfEntity`), so the existing tables need no migration and an
 * artifact inherits its entity's game. See docs/architecture/game-workspaces.md.
 *
 * Absent-value convention (stated once): OMIT a key for "not applicable" (`expected`, `note`,
 * `designDir`). `engine.root: null` is a claim — "no engine project bound" — and renders as
 * "unbound", never as zero or as a failure.
 */

/**
 * Minted ids, never display names (registry: multi-project — identity survives renames).
 *
 * A game id is a VALIDATED string (WP-H1, games as data): the two built-in games are code, any other game is
 * registered at run time by pointing PoF at a folder holding `pof.game.json` (`src/lib/games/registered/`).
 * Validate at a boundary with `isWellFormedGameId` (the `pof.game/1` slug rule), then ask the server whether
 * the id is registered; `isBuiltInGameId` answers for the code-registered pair only.
 */
export type GameId = string;

/** The games registered IN CODE. They can never be registered or shadowed by a folder. */
export type BuiltInGameId = 'pof' | 'gtai';

export const BUILT_IN_GAME_IDS: readonly BuiltInGameId[] = ['pof', 'gtai'];

/** The built-in ids (its meaning before WP-H1; kept so existing callers compile). Registered games are listed by the server. */
export const GAME_IDS: readonly BuiltInGameId[] = BUILT_IN_GAME_IDS;

/**
 * The game-id spelling: the `pof.game/1` manifest's `Slug` (`@pof-std/contracts`, `common.ts`) - a lowercase letter or
 * digit, then 1..62 letters, digits or hyphens. Restated here so this file stays dependency-free (client-safe without
 * zod); `registeredGames.test.ts` pins the two to the same verdicts.
 */
export const GAME_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

export function isWellFormedGameId(v: unknown): v is GameId {
  return typeof v === 'string' && GAME_ID_PATTERN.test(v);
}

/** How a game uses a pipeline: as-is, reworked for its genre, or not built yet. */
export type ManifestFit = 'reuse' | 'reskin' | 'planned';

export interface ManifestEntry {
  /** A registered catalogId, or — for `fit: 'planned'` — the slug the future pipeline will take. */
  catalogId: string;
  fit: ManifestFit;
  /** Reskin intent or planning note, e.g. "quests -> hitman contracts". */
  note?: string;
  /** Declared expected entity count (the coverage basis). ABSENT = no target declared. */
  expected?: number;
}

export type GameEngine =
  | { kind: 'ue5'; root: string | null }
  /** A locked non-UE engine. `root` is the game's own repo, relative to the PoF repo root (`gameRoot.ts`;
   *  `POF_GAME_ROOT_<ID>` overrides). L2 static verify reads its `pof.godot-evidence/1` files; the runtime
   *  tiers (L3/L4 drain, packaging) are UE-only and DEFER with an adapter-missing reason. */
  | { kind: 'godot'; version: string; root: string | null }
  /** A browser game (WP-H1). `root` is the game's own repo; L2 reads its `pof.evidence/1` files (`lint` + `unit-tests`). */
  | { kind: 'web'; root: string | null }
  /** A story/narrative game (WP-H1). Same binding and L2 rule as `web`. */
  | { kind: 'story'; root: string | null }
  | { kind: 'undecided' };

/**
 * Where a game's overnight/day lane runners live (`games/gtai/night/night.mjs --root R`): each root holds a
 * `night.json`, `logs/<lane>/state.json` and `billing.json`; `masters` holds `<group>/<lane>/frames.json`.
 * Paths are relative to the PoF repo root (`POF_GAMES_ROOT`, else cwd). Env overrides (`runnersConfig.ts`):
 * `POF_GAME_RUNNER_ROOTS_<ID>` (`;`-separated) and `POF_GAME_MASTERS_<ID>`.
 */
export interface GameRunners {
  roots: readonly string[];
  masters: string;
}

/**
 * Where lanes leave the owner design questions (`asks/<lane>-<n>.json`) and where answers go (`answers.json`);
 * relative to the PoF repo root. Env override `POF_GAME_DECISIONS_<ID>` (`decisionsConfig.ts`).
 */
export interface GameDecisions {
  root: string;
}

/**
 * The combat lab's inputs: the game tables the combat lanes write (paths relative to a game root OR a lane
 * worktree), the folders the arena writes per-session telemetry JSON into, and the runner roots (by folder name)
 * whose lanes are searched. Nothing is hard-coded in the reader.
 */
export interface GameCombatLab {
  /** `melee` is optional: rivet-motion keeps its timing data in `rivet_melee.json` (grouped, 60 Hz ticks) beside the shared weapons table. */
  tables: { weapons: string; enemies: string; powers: string; melee?: string };
  telemetryDirs: readonly string[];
  /** Folder (relative to a root) where every lane drops its arena station file. */
  stationsDir?: string;
  laneRoots: readonly string[];
  /** The engine's `user://` folder (Godot: `%APPDATA%/<custom_user_dir_name>`), read for telemetry only: a run that
   *  logs to `user://` lands there whatever worktree it ran in. */
  userData?: { appDataFolder: string; telemetryDirs: readonly string[] };
}

/**
 * Where the game's night roots live and where each keeps its morning page (spark game-cockpit, 2026-12-13).
 * `glob` is a sibling-folder pattern relative to the PoF repo root with ONE `*` standing for the night number
 * (gtai: `'../gtai-n*'` -> `kiro/gtai-n39`); `pageDir` is the page folder inside a root, or the folders to try in
 * order, the first holding a `lanes.json` winning (gtai: `['page', 'page-draft']`: n39 wrote `page-draft/`, n40 `page/`).
 */
export interface GameNights {
  glob: string;
  pageDir: string | readonly string[];
}

/** The game's art-direction rounds folder, relative to the PoF repo root (gtai: `'games/gtai/art-direction'`). */
export interface GameArt {
  root: string;
}

/**
 * Studio threads (spark game-cockpit Phase B): each thread works in `<worktrees>/studio-<slug>` on branch
 * `studio/<slug>` cut from `base` of the game repo (`engine.root`); `pageRoot` holds the PoF-owned page of threads
 * marked ready (`<pageRoot>/page-draft/lanes.json`, listed by the Night room as `studio`); `prep` lists gitignored
 * files copied from `prepFrom` (a worktree path, relative to the PoF repo root) into each new worktree.
 * Paths are relative to the PoF repo root. OMIT = Studio is not configured for the game (it says so).
 */
export interface GameStudio {
  worktrees: string;
  base: string;
  pageRoot: string;
  prepFrom?: string;
  prep?: readonly string[];
}

export interface GameDef {
  id: GameId;
  title: string;
  /** The framework pack the game follows (a `pof.game/1` `framework` id). OMIT = none declared (the built-ins). */
  framework?: string;
  /** Profiles whose entities belong to this game. The FIRST is the profile new entities author under. A registered
   *  game declares none yet (`authoringProfileOrNull` -> null; no entity can derive to it). */
  canonProfiles: readonly string[];
  /** `'all'` = every registered pipeline (PoF's own game keeps exactly today's view). */
  manifest: readonly ManifestEntry[] | 'all';
  engine: GameEngine;
  /** Repo-relative folder holding the game's versioned design truth, e.g. 'games/gtai'. */
  designDir?: string;
  /** Lane runner roots + the masters folder; OMIT = the game has no lane runners. */
  runners?: GameRunners;
  /** Owner design-decision folder; OMIT = the game has no decision board. */
  decisions?: GameDecisions;
  /** Combat lab inputs; OMIT = the game has no combat lab. */
  combatLab?: GameCombatLab;
  /** Night roots + morning pages; OMIT = the game has no Night room. */
  nights?: GameNights;
  /** Art-direction rounds; OMIT = the game has no Art room. */
  art?: GameArt;
  /** True when the game has a Voice room (voice stores are keyed by game id). OMIT = no Voice room. */
  voice?: true;
  /** A character collection with individual Cast sheets, independent of the Voice room. */
  cast?: true;
  /** Studio threads; OMIT = no Studio for this game. */
  studio?: GameStudio;
}

/** The split a game's manifest makes of the registered pipelines. */
export interface GameCatalogSplit {
  /** Registered catalogIds this game uses, in manifest order (`'all'` → registration order). */
  inManifest: string[];
  /** Registered catalogIds this game does NOT use (shown only under "show all pipelines"). */
  offManifest: string[];
  /** Manifest entries with `fit: 'planned'` — pipelines the game needs that do not exist yet. */
  planned: ManifestEntry[];
}
