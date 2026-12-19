/**
 * The new game's files: the starter folder copied whole, `game.poof.json` with the user's id and title
 * (every other field kept), and `pof.game.json` (`pof.game/1`). Everything is checked before the first write.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { GAME_FORMAT, GAME_MANIFEST_FILE, parseEngineGame, parseGameManifest, type GameManifest } from '@pof-std/contracts';
import type { Starter } from './starters.ts';

export const ENGINE_MANIFEST_FILE = 'game.poof.json';

export interface ScaffoldPlan {
  /** The starter's `game.poof.json` with `id` and `title` replaced, key order kept. */
  engineGame: Record<string, unknown>;
  gameManifest: GameManifest;
}

export type PlanResult = { ok: true; plan: ScaffoldPlan } | { ok: false; reason: string };

const issuesOf = (r: { ok: false; issues: { path: string; message: string }[] }, file: string): string =>
  r.issues.map((i) => `${file}${i.path === '' ? '' : `.${i.path}`}: ${i.message}`).join('; ');

/** Read the starter's engine manifest and build both manifests for the user's copy. Writes nothing. */
export function planScaffold(starterDir: string, starter: Starter, slug: string, title: string): PlanResult {
  const file = join(starterDir, ENGINE_MANIFEST_FILE);
  if (!existsSync(file)) return { ok: false, reason: `the ${starter.title} starter has no ${ENGINE_MANIFEST_FILE} (${file})` };
  if (!existsSync(join(starterDir, 'index.html'))) return { ok: false, reason: `the ${starter.title} starter has no index.html` };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return { ok: false, reason: `${file} is not JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, reason: `${file} is not a JSON object` };
  const engineGame: Record<string, unknown> = { ...(raw as Record<string, unknown>), id: slug, title };
  const eg = parseEngineGame(engineGame);
  if (!eg.ok) return { ok: false, reason: `the ${starter.title} starter's manifest is not valid pof.engine-game/1 after the rename: ${issuesOf(eg, ENGINE_MANIFEST_FILE)}` };

  const manifest = { format: GAME_FORMAT, id: slug, title, framework: starter.framework, engine: { kind: 'web' } };
  const gm = parseGameManifest(manifest);
  if (!gm.ok) return { ok: false, reason: `the ${GAME_MANIFEST_FILE} for this game would not be valid: ${issuesOf(gm, GAME_MANIFEST_FILE)}` };
  return { ok: true, plan: { engineGame, gameManifest: gm.value } };
}

const SKIP = new Set(['.git', 'node_modules']);

const json = (x: unknown): string => `${JSON.stringify(x, null, 2)}\n`;

/** Copy the starter into `target` (created if missing) and write both manifests. */
export function writeScaffold(starterDir: string, target: string, plan: ScaffoldPlan): void {
  mkdirSync(target, { recursive: true });
  cpSync(starterDir, target, { recursive: true, filter: (src) => !SKIP.has(basename(src)) });
  writeFileSync(join(target, ENGINE_MANIFEST_FILE), json(plan.engineGame));
  // Exactly the five fields of the brief, in this order (the parsed value carries no extras).
  const { format, id, title, framework, engine } = plan.gameManifest;
  writeFileSync(join(target, GAME_MANIFEST_FILE), json({ format, id, title, framework, engine }));
}
