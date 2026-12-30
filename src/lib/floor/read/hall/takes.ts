/**
 * Server-only: the lines whose recordings wait for the owner's verdict on the Voice page, counted for one line of the
 * Hall. What waits is that page's own rule (`queueEntries`), over the lines the quest files hold now, so the number is the
 * one the page shows. No Voice page, no voice store or nothing that waits: no number, never a 0.
 */
import { hashText, queueEntries } from '@/lib/voice/lineQueue';
import { listLines } from '@/lib/voice/voice-db';
import type { QueueLine } from '@/lib/voice/types';
import type { FloorGame } from '@/lib/floor/read/game';
import { questLedger } from '@/lib/floor/read/l2/questDocs';
import { storeRead } from '@/lib/floor/read/storeRead';
import type { FloorHall } from '@/lib/floor/types';
import { workRoomId } from '@/lib/workroom/workrooms';

export function buildTakes(game: FloorGame): FloorHall['takes'] {
  const id = workRoomId(game, 'voice');
  if (!id) return undefined;
  const lines = storeRead('the recordings that wait', 0, () => {
    const { quests, unloaded } = questLedger(game);
    const now = [
      ...quests.flatMap((q) => q.lines.map((l) => ({ questId: q.id, lineId: l.id, speaker: l.speaker, textHash: hashText(l.text) }))),
      // A quest file that does not load keeps the lines it last had, as in the page's queue.
      ...listLines(game.db, id).filter((l) => unloaded.includes(l.questId)),
    ];
    return queueEntries(game.db, id, now as QueueLine[]).filter((e) => e.state === 'awaiting-verdict').length;
  });
  return lines ? { lines } : undefined;
}
