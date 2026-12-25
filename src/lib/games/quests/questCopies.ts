/**
 * SERVER-ONLY (fs). The one reader of a quest: every page, the ledger, the voices and the Story map take the quest
 * from here. The game's own copy (`<game>/project/quests/<id>/quest.json`) is the quest when it exists and reads;
 * else Poof's working copy (`games/gtai/quests/<id>/quest.json`). The game's folder is only read. The council's
 * command line tools do not come here: they judge Poof's working copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { whyUnreadable } from '@/lib/floor/read/l2/questVerdictWords';
import { gameRootFor } from '@/lib/games/gameRoot';
import type { QuestPackage } from '@/lib/games/gtai-quest/types';
import { decodeLaneJson } from '@/lib/games/laneJson';
import { readJsonOnce } from '@/lib/games/quests/fileCache';
import { questDiffers } from '@/lib/games/quests/questDiffers';
import { parseQuestPackage } from '@/lib/games/quests/questParse';
import { QUESTS_REL, questDirRel, type QuestOrigin } from '@/lib/games/quests/questSnapshot';
import { logger } from '@/lib/logger';

/** Where the game keeps its quests, inside its own folder. */
export const GAME_QUESTS_REL = 'project/quests';

/** The game's folder, or null when there is none to look in: then every quest is Poof's copy. */
export const questGameRoot = (root: string): string | null => gameRootFor('gtai', { repoRoot: root });

export interface ShownQuest {
  id: string;
  origin: QuestOrigin;
  /** The shown file as parsed JSON; null when it is missing or does not read. */
  raw: unknown;
  /** The package, when the shown copy is one. */
  pkg: QuestPackage | null;
  /** Why it is not, in the reader's words. */
  error?: string;
  /** Poof's working copy as parsed JSON: what the line judge reads. */
  poofRaw: unknown;
}

const packages = new WeakMap<object, ReturnType<typeof parseQuestPackage>>();
function parsed(raw: unknown, id: string) {
  if (typeof raw !== 'object' || raw === null) return parseQuestPackage(raw, id);
  let p = packages.get(raw);
  if (!p) packages.set(raw, (p = parseQuestPackage(raw, id)));
  return p;
}

interface Copy { there: boolean; file: string; raw: unknown; pkg: QuestPackage | null; error?: string }

function copyOf(base: string, file: string, id: string): Copy {
  const abs = path.join(base, file);
  const none = { file, raw: null, pkg: null };
  if (!fs.existsSync(abs)) return { ...none, there: false, error: `${file} is missing` };
  try {
    const read = readJsonOnce(abs, 'lane', decodeLaneJson);
    if (!read.ok) return { ...none, there: true, error: `quest.json: unreadable JSON: ${read.error}` };
    const p = parsed(read.value, id);
    return { there: true, file, raw: read.value, pkg: p.ok ? p.data : null, ...(p.ok ? {} : { error: p.error }) };
  } catch (e) {
    return { ...none, there: true, error: `quest.json: unreadable JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export function readShownQuest(root: string, id: string, game: string | null = questGameRoot(root)): ShownQuest {
  const poof = copyOf(root, `${questDirRel(id)}/quest.json`, id);
  const own = game ? copyOf(game, `${GAME_QUESTS_REL}/${id}/quest.json`, id) : null;
  const shown = own?.pkg ? own : poof.there || !own?.there ? poof : own;
  const bad = own?.there && !own.pkg ? { copy: 'game' as const, of: own } : poof.there && !poof.pkg ? { copy: 'poof' as const, of: poof } : null;
  const differs = own?.there && poof.there && own.raw !== null && poof.raw !== null ? questDiffers(own.raw, poof.raw) : [];
  return {
    id,
    origin: {
      from: shown === own ? 'game' : 'poof',
      file: shown.file,
      ...(differs.length ? { differs } : {}),
      ...(bad ? { unreadable: { copy: bad.copy, why: whyUnreadable(bad.of.error) } } : {}),
    },
    raw: shown.raw,
    pkg: shown.pkg,
    ...(shown.error ? { error: shown.error } : {}),
    poofRaw: poof.raw,
  };
}

function folders(dir: string, keep: (name: string) => boolean): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.') && keep(d.name))
      .map((d) => d.name);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') logger.warn(`[gtai-quest] can not list ${dir}: ${String(e)}`);
    return [];
  }
}

/** Every quest id: Poof's quest folders, and the game's folders that hold a quest file. Sorted. */
export function listQuestIds(root: string, game: string | null = questGameRoot(root)): string[] {
  const own = game ? folders(path.join(game, GAME_QUESTS_REL), (n) => fs.existsSync(path.join(game, GAME_QUESTS_REL, n, 'quest.json'))) : [];
  return [...new Set([...folders(path.join(root, QUESTS_REL), () => true), ...own])].sort();
}

/** Every quest as shown, as `readLedger` answers for Poof's copies: the packages, and the ids that are there and do not load. */
export function readShownLedger(root: string, game: string | null = questGameRoot(root)): { quests: QuestPackage[]; unloaded: string[] } {
  const quests: QuestPackage[] = [];
  const unloaded: string[] = [];
  for (const id of listQuestIds(root, game)) {
    const q = readShownQuest(root, id, game);
    if (q.pkg) { quests.push(q.pkg); continue; }
    // A folder with no quest file at all holds no quest yet.
    if (q.raw === null && q.error?.endsWith('is missing')) continue;
    logger.warn(`[gtai-quest] skipping ${q.origin.file}: ${q.error}`);
    unloaded.push(id);
  }
  return { quests, unloaded };
}
