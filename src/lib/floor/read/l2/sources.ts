/**
 * Server-only: the designed voices and written lines the L2 pages read, by character. A store that was never written for
 * the game answers nothing. The lore and the survey have one reader each, in `../sources`.
 */
import { hasTable, marks, type FloorGame } from '../game';
import { voiceLines } from '../sources';
import type { Speakers } from './questVoice';

export interface VoiceRow { characterId: string; name: string; status: string }
export interface LineRow { questId: string; lineId: string; speaker: string; text: string; beatTitle: string | null }

/** Designed voices per character (`voice_voices`, every id in `dataIds`). */
export function readVoices(game: FloorGame): Map<string, VoiceRow[]> {
  const out = new Map<string, VoiceRow[]>();
  if (!hasTable(game.db, 'voice_voices')) return out;
  const rows = game.db.prepare(`SELECT characterId, name, status FROM voice_voices WHERE gameId IN (${marks(game.dataIds)}) ORDER BY createdAt`)
    .all(...game.dataIds) as VoiceRow[];
  for (const r of rows) out.set(r.characterId, [...(out.get(r.characterId) ?? []), r]);
  return out;
}

/** Written lines per character (`voice_lines`, present ones, in play order); a speaker with no row in the room keeps the quest's id. */
export function readLines(game: FloorGame, who: Speakers): Map<string, LineRow[]> {
  const out = new Map<string, LineRow[]>();
  for (const l of voiceLines(game)) {
    const id = who.speaker(l.questId, l.speaker).character ?? l.speaker;
    if (l.text) out.set(id, [...(out.get(id) ?? []), { ...l, text: l.text }]);
  }
  return out;
}
