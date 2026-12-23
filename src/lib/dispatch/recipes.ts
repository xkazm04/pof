/**
 * Server-only (fs): where a thought's recipe comes from. Poof's defaults live in `standard/knowhow/recipes/<kind>.json`
 * (`pof.recipe/1`); a game's own fitted recipe in `<game root>/poof/recipes/<kind>.json`, which wins. The first thought
 * of a kind in a game has no game recipe: the agent fits the default (part 0) and approval saves it here.
 *
 * Roots:
 *  - the defaults folder is resolved against the Poof repo root (`resolveGamesRoot`: `POF_GAMES_ROOT`, else cwd),
 *    the same root every other repo-relative reader uses;
 *  - a game's folder is `gameRootFor(id)` (`@/lib/games/gameRoot`): the `POF_GAME_ROOT_<ID>` override, a built-in
 *    game's declared engine root, or a registered game's folder. The studio worktree code binds games the same way.
 *
 * Reads never throw: a missing file is `null`; a file that is present but fails `RecipeSchema` is also `null`, and
 * is logged with the reason (a broken game recipe must not take the thought down; the default is used instead by the
 * caller via `recipeFor`). `saveGameRecipe` refuses a recipe that fails the schema and names why.
 */
import fs from 'node:fs';
import path from 'node:path';
import { RecipeSchema, THOUGHT_KINDS, type Recipe, type ThoughtKind } from '@pof-std/contracts';
import { err, ok, type Result } from '@/types/result';
import { logger } from '@/lib/logger';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';

/** Relative to the Poof repo root. */
export const DEFAULT_RECIPES_DIR = path.join('standard', 'knowhow', 'recipes');
/** Relative to a game's root. */
export const GAME_RECIPES_DIR = path.join('poof', 'recipes');

/** Test seams; every field defaults to the real binding. */
export interface RecipeDeps {
  /** The Poof repo root the defaults folder sits under. Default `resolveGamesRoot()`. */
  repoRoot?: string;
  /** A game's root folder, or null when unbound. Default `gameRootFor(id)`. */
  gameRoot?: (gameId: string) => string | null;
}

function readJson(file: string): unknown | null {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') logger.warn(`[recipes] cannot read ${file}: ${(e as Error).message}`);
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (e) {
    logger.warn(`[recipes] ${file} is not JSON: ${(e as Error).message}`);
    return null;
  }
}

/** Validate a recipe; the error names the first issues with their paths. */
export function validateRecipe(input: unknown): Result<Recipe, string> {
  const r = RecipeSchema.safeParse(input);
  if (r.success) return ok(r.data);
  const issues = r.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
  return err(`not a valid pof.recipe/1: ${issues.join('; ')}`);
}

function readRecipe(file: string, kind: ThoughtKind): Recipe | null {
  const raw = readJson(file);
  if (raw === null) return null;
  const v = validateRecipe(raw);
  if (!v.ok) {
    logger.warn(`[recipes] ${file} refused: ${v.error}`);
    return null;
  }
  if (v.data.kind !== kind) {
    logger.warn(`[recipes] ${file} refused: its kind is "${v.data.kind}", the file is for "${kind}"`);
    return null;
  }
  return v.data;
}

const isKind = (k: string): k is ThoughtKind => (THOUGHT_KINDS as readonly string[]).includes(k);

/** The file Poof's default recipe for a kind is read from. */
export function defaultRecipePath(kind: ThoughtKind, deps: RecipeDeps = {}): string {
  return path.join(deps.repoRoot ?? resolveGamesRoot(), DEFAULT_RECIPES_DIR, `${kind}.json`);
}

/** The file a game's recipe for a kind lives in, or why the game has no folder. */
export function gameRecipePath(gameId: string, kind: ThoughtKind, deps: RecipeDeps = {}): Result<string, string> {
  if (deps.gameRoot) {
    const root = deps.gameRoot(gameId);
    return root === null ? err(`no game root for ${gameId}`) : ok(path.join(root, GAME_RECIPES_DIR, `${kind}.json`));
  }
  const root = gameRootFor(gameId);
  if (root === null) return err(noGameRootReason(gameId));
  return ok(path.join(root, GAME_RECIPES_DIR, `${kind}.json`));
}

/** Poof's default recipe for a kind (`other` has none: the agent plans it as part 0). */
export function defaultRecipe(kind: ThoughtKind, deps: RecipeDeps = {}): Recipe | null {
  if (kind === 'other' || !isKind(kind)) return null;
  return readRecipe(defaultRecipePath(kind, deps), kind);
}

/** The game's own recipe for a kind, when it has one saved. */
export function gameRecipe(gameId: string, kind: ThoughtKind, deps: RecipeDeps = {}): Recipe | null {
  if (!isKind(kind)) return null;
  const file = gameRecipePath(gameId, kind, deps);
  return file.ok ? readRecipe(file.data, kind) : null;
}

/** Which recipe a new thought follows: the game's own (no fit needed), else the default to fit, else none. */
export function recipeFor(gameId: string, kind: ThoughtKind, deps: RecipeDeps = {}):
  | { source: 'game'; recipe: Recipe }
  | { source: 'default'; recipe: Recipe }
  | { source: 'none' } {
  const own = gameRecipe(gameId, kind, deps);
  if (own) return { source: 'game', recipe: own };
  const def = defaultRecipe(kind, deps);
  return def ? { source: 'default', recipe: def } : { source: 'none' };
}

/** What `saveGameRecipe` wrote, by file. On `globalThis`: route bundles and the runner each load their own copy of this module. */
const SAVED = Symbol.for('pof.dispatch.saved-recipes');
const saved = ((globalThis as Record<symbol, unknown>)[SAVED] ??= new Map<string, string>()) as Map<string, string>;

/** Whether this file still holds exactly what Poof saved there. The fence uses it: Poof's own save is not the agent's doing. */
export function isSavedRecipe(file: string): boolean {
  const text = saved.get(path.resolve(file));
  if (text === undefined) return false;
  try { return fs.readFileSync(file, 'utf8') === text; } catch { return false; }
}

/** Save an approved fitted recipe in the game folder. */
export function saveGameRecipe(gameId: string, recipe: Recipe, deps: RecipeDeps = {}): Result<{ path: string }, string> {
  const v = validateRecipe(recipe);
  if (!v.ok) return v;
  const file = gameRecipePath(gameId, v.data.kind, deps);
  if (!file.ok) return file;
  try {
    fs.mkdirSync(path.dirname(file.data), { recursive: true });
    const text = `${JSON.stringify(v.data, null, 2)}\n`;
    saved.set(path.resolve(file.data), text);
    // Written beside it first: a half-written recipe would read as broken, and the game would fall back to the default.
    const tmp = `${file.data}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file.data);
  } catch (e) {
    return err(`cannot write ${file.data}: ${(e as Error).message}`);
  }
  return ok({ path: file.data });
}
