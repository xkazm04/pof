/**
 * Server-only: the live sources the L0 and L1 read models read beyond the status snapshot, each answered for every id in
 * `game.dataIds` (a registered game and the built-in bound to the same folder share their stores). Each reader answers
 * `undefined` / `[]` when the game has no such source, never a stand-in: the caller then derives an honest state.
 *
 *  - combat lab tables (`GameDef.combatLab`: weapons, melee, enemies, powers), the existing `readCombatLab`;
 *  - the quest ledger (`contractsLedger`), which today exists for the game ids in `QUEST_LEDGER_IDS` only (the same rule
 *    as `GET /api/games/[gameId]/quests`);
 *  - voice lines, takes and voices (`voice_lines`, `voice_takes`, `voice_voices`);
 *  - the agent-written lore and survey documents (`gs_lore`, `gs_survey`), parsed through their contracts.
 */
import { LoreSchema, SurveySchema, type Lore, type Survey } from '@pof-std/contracts';
import { builtInGame } from '@/lib/games/registry';
import { gameRootFor } from '@/lib/games/gameRoot';
import { readLanesBoard } from '@/lib/games/runners/readRunners';
import { readCombatLab } from '@/lib/games/combatLab/readCombatLab';
import { resolveSources } from '@/lib/games/combatLab/combatSources';
import type { CombatTable, CombatTableKey } from '@/lib/games/combatLab/combatTypes';
import { contractsLedger } from '@/lib/catalog/pipelines/contracts/contractsSync';
import { floorDocRow } from '@/lib/game-status/floorWrites';
import { parseJsonWith } from '@/lib/floor/door';
import { hasTable, marks, type FloorGame } from './game';

export type CombatRows = CombatTable['rows'];

/** The combat lab's tables for the game, keyed by table, or undefined when no data id declares a combat lab. */
export function combatTables(game: FloorGame): { gameId: string; tables: Partial<Record<CombatTableKey, CombatRows>> } | undefined {
  for (const id of game.dataIds) {
    const cfg = builtInGame(id)?.combatLab;
    if (!cfg) continue;
    const set = resolveSources(cfg, gameRootFor(id), readLanesBoard(id), 'auto');
    if (!set) continue;
    const read = readCombatLab(id, cfg, set.selected, set.pickable, 'auto', game.now);
    const tables: Partial<Record<CombatTableKey, CombatRows>> = {};
    for (const t of read.tables) if (t.state === 'ok') tables[t.key] = t.rows;
    return { gameId: id, tables };
  }
  return undefined;
}

/** Game ids that own a quest ledger today (`GET /api/games/[gameId]/quests` answers for these only). */
export const QUEST_LEDGER_IDS: readonly string[] = ['gtai'];

export type LedgerQuest = ReturnType<typeof contractsLedger>[number];

export function questLedger(game: FloorGame): { gameId: string; quests: LedgerQuest[] } | undefined {
  const id = game.dataIds.find((d) => QUEST_LEDGER_IDS.includes(d));
  if (!id) return undefined;
  try {
    return { gameId: id, quests: contractsLedger() };
  } catch {
    return undefined;
  }
}

export interface VoiceLineRow {
  gameId: string; questId: string; lineId: string; speaker: string; text: string | null; lineClass: string | null;
  beatId: string | null; beatTitle: string | null; questOrder: number | null; lineOrder: number | null;
}

/** Voice lines of every data id, in quest then line order. */
export function voiceLines(game: FloorGame): VoiceLineRow[] {
  if (!hasTable(game.db, 'voice_lines')) return [];
  return game.db.prepare(`SELECT gameId, questId, lineId, speaker, text, lineClass, beatId, beatTitle, questOrder, lineOrder
    FROM voice_lines WHERE gameId IN (${marks(game.dataIds)}) ORDER BY questOrder, lineOrder`).all(...game.dataIds) as VoiceLineRow[];
}

/** lineId -> { n takes, ok approved takes }. */
export function voiceTakes(game: FloorGame): Map<string, { n: number; ok: number }> {
  if (!hasTable(game.db, 'voice_takes')) return new Map();
  const rows = game.db.prepare(`SELECT lineId, count(*) AS n, sum(verdict = 'approved') AS ok FROM voice_takes
    WHERE gameId IN (${marks(game.dataIds)}) GROUP BY lineId`).all(...game.dataIds) as { lineId: string; n: number; ok: number | null }[];
  return new Map(rows.map((r) => [r.lineId, { n: r.n, ok: r.ok ?? 0 }]));
}

/** characterId -> { status: count } over `voice_voices` (`cast`, `candidate`, ...). */
export function voicesByCharacter(game: FloorGame): Map<string, Record<string, number>> {
  if (!hasTable(game.db, 'voice_voices')) return new Map();
  const rows = game.db.prepare(`SELECT characterId, status, count(*) AS n FROM voice_voices WHERE gameId IN (${marks(game.dataIds)})
    GROUP BY characterId, status`).all(...game.dataIds) as { characterId: string; status: string; n: number }[];
  const out = new Map<string, Record<string, number>>();
  for (const r of rows) out.set(r.characterId, { ...(out.get(r.characterId) ?? {}), [r.status]: r.n });
  return out;
}

/** The voice word a character's voice rows give: cast -> done, candidates only -> partial, none -> missing. */
export function voiceCoverage(v: Record<string, number> | undefined): 'done' | 'partial' | 'missing' {
  if (v?.cast) return 'done';
  return v && Object.values(v).some((n) => n > 0) ? 'partial' : 'missing';
}

/** The agent-written lore of the game (`setLore`), or undefined when none (or the stored one no longer parses). */
export function storedLore(game: FloorGame): { lore: Lore; by: string; at: string } | undefined {
  const row = floorDocRow(game.db, 'lore', game.id);
  if (!row) return undefined;
  const r = parseJsonWith(LoreSchema, row.body_json);
  return r.ok ? { lore: r.data, by: row.by, at: row.updated_at } : undefined;
}

export function storedSurvey(game: FloorGame): Survey | undefined {
  const row = floorDocRow(game.db, 'survey', game.id);
  if (!row) return undefined;
  const r = parseJsonWith(SurveySchema, row.body_json);
  return r.ok ? r.data : undefined;
}
