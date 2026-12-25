import fs from 'node:fs';
import path from 'node:path';
import { logger } from '@/lib/logger';
import { GTAI_CAST } from '@/lib/games/gtai-quest/campaignBaseline';
import { parseQuestRules } from '@/lib/games/gtai-quest/questRules';
import { parseQuestPlaces } from '@/lib/games/gtai-quest/questPlaces';
import { gameRootFor } from '@/lib/games/gameRoot';
import { decodeLaneJson } from '@/lib/games/laneJson';
import { readJsonOnce } from '@/lib/games/quests/fileCache';
import { parseQuestPackage } from '@/lib/games/quests/questParse';
import { QUEST_ECONOMY_SCHEMA } from '@/lib/games/gtai-quest/types';
import type {
  CouncilSeat,
  LineJudgeReport,
  QuestEconomyTable,
  QuestGuardContext,
  QuestPackage,
  QuestPlaces,
  QuestProposal,
  QuestRules,
} from '@/lib/games/gtai-quest/types';

/**
 * File-backed loaders (server/CLI only; guards stay pure). Plain node fs, no `server-only`, so the
 * council and runtime scripts can import them under `npx tsx`.
 * `root` = repo root (default `process.cwd()`); reads `games/gtai/{balance/quest-economy.json, voices/*.md,
 * quests/<id>/quest.json}`. Folders starting with `_` under `quests/` are never ledger quests.
 * Nothing here throws on bad input: an unreadable file is logged and skipped, a missing one is absent. A package
 * must carry every field the guards dereference (`parseQuestPackage`, the Plan step's own criterion), because one
 * that does not would throw in the guards of every OTHER quest.
 */

const gtai = (root: string, ...parts: string[]): string => path.join(root, 'games', 'gtai', ...parts);

/** Read once while the file is unchanged (`fileCache`): the parsed values are shared, so no reader changes them. */
function readJson(file: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return readJsonOnce(file, 'lane', decodeLaneJson);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function loadLedger(root: string = process.cwd()): QuestPackage[] {
  return readLedger(root).quests;
}

/** The ledger, plus the ids of the packages that are on disk but do not load (unreadable, or a field is missing). */
export function readLedger(root: string = process.cwd()): { quests: QuestPackage[]; unloaded: string[] } {
  const dir = gtai(root, 'quests');
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { quests: [], unloaded: [] };
  }
  const out: QuestPackage[] = [];
  const unloaded: string[] = [];
  for (const e of entries.filter((d) => d.isDirectory() && !d.name.startsWith('_')).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const file = path.join(dir, e.name, 'quest.json');
    if (!fs.existsSync(file)) continue;
    const r = readJson(file);
    if (!r.ok) { logger.warn(`[gtai-quest] skipping ${file}: ${r.error}`); unloaded.push(e.name); continue; }
    const parsed = parseQuestPackage(r.value, e.name);
    if (!parsed.ok) { logger.warn(`[gtai-quest] skipping ${file}: ${parsed.error}`); unloaded.push(e.name); continue; }
    out.push(parsed.data);
  }
  return { quests: out, unloaded };
}

function loadEconomy(root: string): QuestEconomyTable | null {
  const file = gtai(root, 'balance', 'quest-economy.json');
  if (!fs.existsSync(file)) return null;
  const r = readJson(file);
  if (!r.ok || !isObject(r.value) || r.value.schema !== QUEST_ECONOMY_SCHEMA || !isObject(r.value.acts) || !Array.isArray(r.value.soulUpgradePrices)) {
    logger.warn(`[gtai-quest] economy table unreadable (${file}); economy is unmeasured`);
    return null;
  }
  return r.value as unknown as QuestEconomyTable;
}

function loadVoiceBibles(root: string): Set<string> {
  try {
    return new Set(fs.readdirSync(gtai(root, 'voices')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)));
  } catch {
    return new Set();
  }
}

/** Where the runtime keeps its quest vocabulary, inside the game repo. */
export const QUEST_RULES_PATH = ['project', 'data', 'tables', 'quest_rules.json'] as const;

/**
 * The runtime's vocabulary from `<gameRoot>/project/data/tables/quest_rules.json`, or `null` (and a logged
 * reason) when the root is unresolved, the file is missing, or it is not `gtai.quest-rules/2`. Never throws:
 * `null` makes the vocabulary guard `unmeasured`, which the pipeline reads as "not yet", never as green.
 */
export function loadQuestRules(gameRoot: string | null): QuestRules | null {
  if (gameRoot === null) return null;
  const file = path.join(gameRoot, ...QUEST_RULES_PATH);
  if (!fs.existsSync(file)) { logger.warn(`[gtai-quest] no ${file}; the vocabulary guard is unmeasured`); return null; }
  const r = readJson(file);
  if (!r.ok) { logger.warn(`[gtai-quest] ${file} unreadable (${r.error}); the vocabulary guard is unmeasured`); return null; }
  const parsed = parseQuestRules(r.value);
  if (!parsed.ok) { logger.warn(`[gtai-quest] ${file}: ${parsed.error}; the vocabulary guard is unmeasured`); return null; }
  return parsed.data;
}

/** Where the world keeps its staged places tables (`<quest_id_with_underscores>_places.json`), inside the game repo. */
export const QUEST_PLACES_DIR = ['project', 'data', 'tables'] as const;

const PLACES_SUFFIX = '_places.json';

/**
 * Every staged places table under `<gameRoot>/project/data/tables/`, keyed by quest id (`collect_call_places.json`
 * is `collect-call`). An unreadable or off-schema table is logged and skipped: that quest is then simply not
 * place-checked. Never throws.
 */
export function loadQuestPlaces(gameRoot: string | null): Map<string, QuestPlaces> {
  const out = new Map<string, QuestPlaces>();
  if (gameRoot === null) return out;
  const dir = path.join(gameRoot, ...QUEST_PLACES_DIR);
  let files: string[];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(PLACES_SUFFIX)).sort(); } catch { return out; }
  for (const f of files) {
    const r = readJson(path.join(dir, f));
    const parsed = r.ok ? parseQuestPlaces(r.value) : null;
    if (parsed?.ok) out.set(f.slice(0, -PLACES_SUFFIX.length).replace(/_/g, '-'), parsed.data);
    else logger.warn(`[gtai-quest] ${f}: ${r.ok ? (parsed && !parsed.ok ? parsed.error : '') : r.error}; that quest is not place-checked`);
  }
  return out;
}

/**
 * Context for assessing a quest (uniqueness skips the subject by id; nothing is excluded here).
 * `gameRoot`: the game repo (`undefined` = resolve it via `gameRootFor('gtai')`: `POF_GAME_ROOT_GTAI`, else
 * `engine.root` against `root`; `null` = none). It only feeds the vocabulary guard (rules and places).
 * `ledger`: the quests compared with. Default: Poof's working copies (what the command line tools judge); the
 * quest ledger hands in the shown copies (`quests/questCopies.ts`).
 */
export function loadQuestContext(
  root: string = process.cwd(),
  judge: LineJudgeReport | null = null,
  gameRoot?: string | null,
  ledger: QuestPackage[] = loadLedger(root),
): QuestGuardContext {
  const cast = new Set<string>(GTAI_CAST.map((c) => c.id));
  for (const p of ledger) for (const c of p.characters ?? []) cast.add(c.id);
  const resolved = gameRoot === undefined ? gameRootFor('gtai', { repoRoot: root }) : gameRoot;
  return { economy: loadEconomy(root), voiceBibles: loadVoiceBibles(root), cast, ledger, judge, rules: loadQuestRules(resolved), places: loadQuestPlaces(resolved) };
}

const SEATS: readonly CouncilSeat[] = ['claude', 'grok'];

/** A council run's proposals: `<runDir>/proposals.<seat>.json` (each an array of 2). A missing or
 *  unreadable file means that seat produced nothing. */
export function loadProposals(runDir: string): QuestProposal[] {
  const out: QuestProposal[] = [];
  for (const seat of SEATS) {
    const file = path.join(runDir, `proposals.${seat}.json`);
    if (!fs.existsSync(file)) continue;
    const r = readJson(file);
    if (!r.ok || !Array.isArray(r.value)) {
      logger.warn(`[gtai-quest] ${file}: ${r.ok ? 'not an array' : r.error}; seat ${seat} produced nothing`);
      continue;
    }
    for (const p of r.value) if (isObject(p)) out.push(p as unknown as QuestProposal);
  }
  return out;
}
