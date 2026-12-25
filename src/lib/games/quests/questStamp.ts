/**
 * SERVER-ONLY. Whether anything the quest ledger reads has changed, asked by file stamps: one `stat` per input, no
 * file is opened and nothing is checked again. The inputs: every file under the quest folders (packages, judge
 * reports, art, evidence, council runs), the voice bibles, the economy table and the game's quest tables.
 */
import fs from 'node:fs';
import path from 'node:path';
import { gameRootFor } from '@/lib/games/gameRoot';
import { QUEST_RULES_PATH } from '@/lib/games/gtai-quest/loadContext';
import { stampOf } from '@/lib/games/quests/fileCache';
import { QUESTS_REL } from '@/lib/games/quests/questSnapshot';

function walk(dir: string, into: string[]): void {
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { into.push(`${dir}=-`); return; }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) { into.push(`${abs}/`); walk(abs, into); } else into.push(`${abs}=${stampOf(abs) ?? '-'}`);
  }
}

export function questStamp(root: string): string {
  const out: string[] = [];
  for (const rel of [QUESTS_REL, 'games/gtai/voices', 'games/gtai/balance']) walk(path.join(root, rel), out);
  const game = gameRootFor('gtai', { repoRoot: root });
  out.push(`game=${game ?? '-'}`);
  if (game) walk(path.join(game, ...QUEST_RULES_PATH.slice(0, -1)), out);
  return out.join('\n');
}
