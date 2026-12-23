/**
 * Server-only (fs): where a game's night roots are (spark game-cockpit, 2026-12-13). Config, never hard-coded in a
 * reader: `GameDef.nights.glob` (relative to the PoF repo root: `POF_GAMES_ROOT`, else cwd) with the env override
 * `POF_GAME_NIGHTS_<ID>` (a glob, absolute or repo-relative). The glob's LAST segment holds exactly one `*`, which
 * stands for the night number (`../gtai-n*` -> `gtai-n39` is night `n39`); the folders above it hold none.
 * One more id, `studio`, names the PoF-owned page of Studio threads marked ready (`studioNightRoot`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { STUDIO_NIGHT_ID } from '@/lib/games/nights/nightTypes';
import type { GameDef, GameId } from '@/lib/games/types';

type Env = Readonly<Record<string, string | undefined>>;

/** A night id: `n` and 1-4 digits. Anything else (a path, `..`) is refused before use. */
export const NIGHT_ID = /^n\d{1,4}$/;
/** The page folder when only the env override names a glob. */
export const DEFAULT_PAGE_DIR = 'page-draft';

export const nightsEnvVar = (id: GameId) => `POF_GAME_NIGHTS_${id.toUpperCase().replace(/-/g, '_')}`;

export interface NightsDeps {
  env?: Env;
  /** The PoF repo root a relative glob resolves against. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
}

export interface NightRoot {
  night: string;
  num: number;
  /** Absolute root folder. */
  root: string;
  /** Absolute page folder inside it. */
  pageDir: string;
}

export type NightsConfig =
  | { ok: true; glob: string; roots: NightRoot[] }
  | { ok: false; glob: string; reason: string };

/** The page folders a game's night root may hold, in the order they are tried. */
export function pageDirsOf(game: GameDef): string[] {
  const d = game.nights?.pageDir ?? DEFAULT_PAGE_DIR;
  return typeof d === 'string' ? [d] : [...d];
}

/** The first of `rels` under `root` that holds a `lanes.json`; none does: the first (where a page would go). */
export function pageDirIn(root: string, rels: readonly string[]): string {
  const found = rels.find((rel) => fs.existsSync(path.join(root, rel, 'lanes.json')));
  return path.join(root, found ?? rels[0]);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `null` = the game declares no nights and no env override names a glob. Roots are newest first. */
export function nightsConfigFor(game: GameDef, deps: NightsDeps = {}): NightsConfig | null {
  const env = deps.env ?? process.env;
  const glob = env[nightsEnvVar(game.id)]?.trim() || game.nights?.glob;
  if (!glob) return null;
  const pageRels = pageDirsOf(game);
  const outside = pageRels.find((rel) => path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..'));
  if (outside !== undefined || !pageRels.length) {
    return { ok: false, glob, reason: `pageDir ${outside ?? '(none)'} must be a folder inside the night root` };
  }
  const abs = path.resolve(deps.repoRoot ?? resolveGamesRoot(env), glob);
  const dir = path.dirname(abs);
  const pattern = path.basename(abs);
  if (dir.includes('*') || pattern.split('*').length !== 2) {
    return { ok: false, glob, reason: `the nights glob ${glob} must hold exactly one *, in its last segment` };
  }
  const [pre, post] = pattern.split('*');
  const re = new RegExp(`^${escapeRe(pre)}(\\d{1,4})${escapeRe(post)}$`, process.platform === 'win32' ? 'i' : '');
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch {
    return { ok: false, glob, reason: `the night roots' folder ${dir} is not on disk` };
  }
  const roots: NightRoot[] = [];
  for (const e of entries) {
    const m = e.isDirectory() ? re.exec(e.name) : null;
    if (!m) continue;
    const root = path.join(dir, e.name);
    roots.push({ night: `n${m[1]}`, num: Number(m[1]), root, pageDir: pageDirIn(root, pageRels) });
  }
  roots.sort((a, b) => b.num - a.num || a.root.localeCompare(b.root));
  return { ok: true, glob, roots };
}

/** The one root of `night`, or undefined (also for an id that is not a night id). */
export function nightRootOf(cfg: NightsConfig | null, night: string): NightRoot | undefined {
  if (!cfg?.ok || !NIGHT_ID.test(night)) return undefined;
  return cfg.roots.find((r) => r.night === night);
}

// ── The Studio page (spark game-cockpit Phase B) ─────────────────────────────────────────────────────────────

/** A night id the room accepts: `n<digits>` or the PoF-owned Studio page `studio` (`STUDIO_NIGHT_ID`). */
export const isNightId = (night: string): boolean => NIGHT_ID.test(night) || night === STUDIO_NIGHT_ID;

export const studioPageEnvVar = (id: GameId) => `POF_GAME_STUDIO_PAGE_${id.toUpperCase().replace(/-/g, '_')}`;

/**
 * The `studio` night's root: `GameDef.studio.pageRoot` (env override `POF_GAME_STUDIO_PAGE_<ID>`), page folder
 * `page-draft`. `undefined` = the game has no Studio. The root need not exist yet (the first ready creates it).
 */
export function studioNightRoot(game: GameDef, deps: NightsDeps = {}): NightRoot | undefined {
  const env = deps.env ?? process.env;
  const rel = env[studioPageEnvVar(game.id)]?.trim() || game.studio?.pageRoot;
  if (!rel) return undefined;
  const root = path.resolve(deps.repoRoot ?? resolveGamesRoot(env), rel);
  return { night: STUDIO_NIGHT_ID, num: Number.POSITIVE_INFINITY, root, pageDir: path.join(root, DEFAULT_PAGE_DIR) };
}

/** The root of `night` for a game: a numbered night from the glob, or the Studio page. */
export function nightRootFor(game: GameDef, night: string, deps: NightsDeps = {}): NightRoot | undefined {
  return night === STUDIO_NIGHT_ID ? studioNightRoot(game, deps) : nightRootOf(nightsConfigFor(game, deps), night);
}
