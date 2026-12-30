/**
 * Server-only (fs): the game's own quest file (`<game>/project/quests/<id>/quest.json`) as the voice export writes it
 * and reads it back: which take each line plays. Another program writes the file too, so it is read as a lane file is
 * (a byte order mark is no damage), and one that can not be read is said, never taken for a quest without voices.
 */
import path from 'node:path';
import fs from 'node:fs';
import { decodeLaneJson, decodeLaneText } from '@/lib/games/laneJson';
import { GAME_QUESTS_REL } from '@/lib/games/quests/questCopies';
import { whyUnreadable } from '@/lib/games/quests/whyUnreadable';
import type { Result } from '@/types/result';

export interface GameQuestDoc { lines: Array<{ id: string; audio?: unknown; audioTake?: unknown }> }

export const gameQuestFile = (gameRoot: string, questId: string): string => path.join(gameRoot, ...GAME_QUESTS_REL.split('/'), questId, 'quest.json');

/** The quest inside the file, or null when it holds none (`lines[]`, each with an id). */
function questOf(doc: unknown): GameQuestDoc | null {
  const lines = typeof doc === 'object' && doc !== null ? (doc as { lines?: unknown }).lines : undefined;
  const ok = Array.isArray(lines) && lines.every((l) => typeof l === 'object' && l !== null && typeof (l as { id?: unknown }).id === 'string');
  return ok ? (doc as GameQuestDoc) : null;
}

/** Every line the game's file has -> the take an earlier Voice-room export left on it (`audioTake.takeId`), or null where it plays none. */
export function gameLines(q: GameQuestDoc): Map<string, string | null> {
  return new Map(q.lines.map((l) => {
    const take = (l.audioTake as { takeId?: unknown } | null | undefined)?.takeId;
    return [l.id, typeof l.audio === 'string' && l.audio && typeof take === 'string' ? take : null];
  }));
}

/** The file to change and write back, with its line ending; or why it can not be read, in plain words. */
export function readGameQuest(file: string): Result<{ doc: GameQuestDoc; eol: '\r\n' | '\n' }, string> {
  try {
    const buf = fs.readFileSync(file);
    const doc = questOf(decodeLaneJson(buf));
    if (!doc) return { ok: false, error: whyUnreadable('lines: not a list of lines') };
    return { ok: true, data: { doc, eol: decodeLaneText(buf).includes('\r\n') ? '\r\n' : '\n' } };
  } catch (e) {
    return { ok: false, error: whyUnreadable(e instanceof Error ? e.message : String(e)) };
  }
}
