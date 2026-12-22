/**
 * Server-only: the agent-written documents and the voice stores the L2 pages read. Each reader answers nothing (an
 * empty list or undefined) when the store has never been written for the game; a broken stored document is treated
 * the same way (the write door validated it, so rot is not this page's to report).
 */
import { LoreSchema, SurveySchema, type Lore, type SurveyItem } from '@pof-std/contracts';
import { parseJsonWith } from '@/lib/floor/door';
import { hasTable, marks, type FloorGame } from '../game';
import { voiceLines } from '../sources';
import type { Speakers } from './questVoice';

interface DocRow { body_json: string }

function doc(game: FloorGame, table: 'gs_lore' | 'gs_survey'): string | undefined {
  if (!hasTable(game.db, table)) return undefined;
  const row = game.db.prepare(`SELECT body_json FROM ${table} WHERE game_id = ?`).get(game.id) as DocRow | undefined;
  return row?.body_json;
}

/** The game's lore (`setLore`), or undefined. */
export function readLore(game: FloorGame): Lore | undefined {
  const r = parseJsonWith(LoreSchema, doc(game, 'gs_lore'));
  return r.ok ? r.data : undefined;
}

/** The game's survey captures (`setSurvey`). */
export function readSurvey(game: FloorGame): SurveyItem[] {
  const r = parseJsonWith(SurveySchema, doc(game, 'gs_survey'));
  return r.ok ? r.data.items : [];
}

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
