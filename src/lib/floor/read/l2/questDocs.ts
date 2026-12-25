/**
 * Server-only: the game's quest packages and who their characters are: what every reader of a quest starts from (the
 * quest and beat pages, the act boards, the rooms' rows, the voice of a line).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { questDirRel } from '@/lib/games/quests/questSnapshot';
import { readShownLedger } from '@/lib/games/quests/questCopies';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import type { QuestPackage } from '@/lib/games/gtai-quest/types';
import { perRead, type FloorGame } from '../game';
import { dependOnQuests, QUEST_LEDGER_IDS } from '../sources';
import { storeRead } from '../storeRead';

export type Prod = NonNullable<StatusSnapshot['production']>;

/** The game's quest packages as shown (the game's copy when it reads: `questCopies`), no grading: cheap enough for the index. */
export function questDocs(game: FloorGame): QuestPackage[] {
  if (!game.dataIds.some((d) => QUEST_LEDGER_IDS.includes(d))) return [];
  dependOnQuests();
  return perRead(game, 'quest-docs', () => storeRead('the quest files', [], () => readShownLedger(resolveGamesRoot()).quests));
}

export const questSource = (id: string): string => `${questDirRel(id)}/quest.json`;

/** The Characters row a story name is: the same id, or exactly the same full name. */
export function characterRow(game: FloorGame, c: { id: string; name: string }): Prod['characters'][number] | undefined {
  const all = game.snapshot?.production?.characters ?? [];
  return all.find((x) => x.id === c.id) ?? all.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
}
