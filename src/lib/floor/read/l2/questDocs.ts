/**
 * Server-only: the game's quest packages and who their characters are: what every reader of a quest starts from (the
 * quest and beat pages, the act boards, the rooms' rows, the voice of a line).
 */
import path from 'node:path';
import type { StatusSnapshot } from '@pof-std/contracts';
import { questDirRel } from '@/lib/games/quests/questSnapshot';
import { listQuestIds } from '@/lib/games/quests/questRead';
import { parseQuestPackage } from '@/lib/games/quests/questParse';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import type { QuestPackage } from '@/lib/games/gtai-quest/types';
import { readJsonFile } from '@/lib/floor/door';
import { dependOn } from '../deps';
import type { FloorGame } from '../game';
import { QUEST_LEDGER_IDS } from '../sources';
import { storeRead } from '../storeRead';

export type Prod = NonNullable<StatusSnapshot['production']>;

/** The game's quest packages, parsed (no grading): cheap enough for the index. */
export function questDocs(game: FloorGame): QuestPackage[] {
  if (!game.dataIds.some((d) => QUEST_LEDGER_IDS.includes(d))) return [];
  return storeRead('the quest files', [], () => {
    const root = resolveGamesRoot();
    dependOn('quest-folders', () => listQuestIds(root).join());
    return listQuestIds(root).flatMap((id) => {
      const raw = readJsonFile(path.join(root, questDirRel(id), 'quest.json'));
      const p = raw.ok ? parseQuestPackage(raw.data, id) : raw;
      return p.ok ? [p.data] : [];
    });
  });
}

export const questSource = (id: string): string => `${questDirRel(id)}/quest.json`;

/** The Characters row a story name is: the same id, or exactly the same full name. */
export function characterRow(game: FloorGame, c: { id: string; name: string }): Prod['characters'][number] | undefined {
  const all = game.snapshot?.production?.characters ?? [];
  return all.find((x) => x.id === c.id) ?? all.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
}
