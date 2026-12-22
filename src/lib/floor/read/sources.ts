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
import path from 'node:path';
import { LoreSchema, SurveySchema, type Lore, type Survey } from '@pof-std/contracts';
import { builtInGame } from '@/lib/games/registry';
import { gameRootFor } from '@/lib/games/gameRoot';
import { isBuiltInGameId } from '@/lib/games/registry';
import type { GameCombatLab } from '@/lib/games/types';
import { readLanesBoard } from '@/lib/games/runners/readRunners';
import { readCombatLab, type SourceDir } from '@/lib/games/combatLab/readCombatLab';
import { resolveSources } from '@/lib/games/combatLab/combatSources';
import type { CombatTable, CombatTableKey } from '@/lib/games/combatLab/combatTypes';
import { contractsLedger } from '@/lib/catalog/pipelines/contracts/contractsSync';
import { floorDocRow } from '@/lib/game-status/floorWrites';
import { parseJsonWith } from '@/lib/floor/door';
import fs from 'node:fs';
import { QUESTS_REL } from '@/lib/catalog/pipelines/contracts/contractsSnapshot';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import { fileStamp, dependOn, dependOnFile } from './deps';
import { hasTable, marks, perRead, type FloorGame } from './game';

export type CombatRows = CombatTable['rows'];

/** The lane board as the read models need it: lanes, folders and states, without asking git for commits (a process per lane). */
export const lanesOf = (id: Parameters<typeof readLanesBoard>[0]) => readLanesBoard(id, { git: () => '' });

/** The folders the lab reads for one id, or undefined when it declares no lab (or its asked source is gone). */
function labSources(id: string): { cfg: GameCombatLab; set: NonNullable<ReturnType<typeof resolveSources>> } | undefined {
  const cfg = builtInGame(id)?.combatLab;
  if (!cfg || !isBuiltInGameId(id)) return undefined;
  const set = resolveSources(cfg, gameRootFor(id), lanesOf(id), 'auto');
  return set ? { cfg, set } : undefined;
}

const labStamp = (cfg: GameCombatLab, dirs: readonly SourceDir[]): string => dirs.filter((d) => !d.telemetryDirs)
  .map((d) => `${d.id}=${Object.values(cfg.tables).map((rel) => (rel ? fileStamp(path.join(d.root, rel)) : '')).join(',')}`).join(';');

/** Report the combat lab's tables (which folders hold them, and each file) as something this read depends on. */
export function dependOnCombatLab(game: FloorGame): void {
  for (const id of game.dataIds) {
    if (!builtInGame(id)?.combatLab) continue;
    dependOn(`combat-lab:${id}`, () => { const s = labSources(id); return s ? labStamp(s.cfg, s.set.selected) : '-'; });
  }
}

/**
 * The game's own files a record builder may open by itself (not through `door` / `places`): the lab's tables, every
 * table beside them (the city grid's district and places) and the list of quest packages.
 */
export function dependOnGameFiles(game: FloorGame): void {
  dependOnCombatLab(game);
  for (const id of game.dataIds) {
    const cfg = builtInGame(id)?.combatLab;
    const root = cfg ? gameRootFor(id) : null;
    if (!cfg || !root) continue;
    const dirs = [...new Set(Object.values(cfg.tables).flatMap((rel) => (rel ? [path.dirname(path.join(root, rel))] : [])))];
    dependOn(`tables:${id}`, () => dirs.map((d) => {
      let names: string[] = [];
      try { names = fs.readdirSync(d).filter((n) => n.endsWith('.json')).sort(); } catch { /* no folder: nothing listed */ }
      return names.map((n) => `${n}=${fileStamp(path.join(d, n))}`).join(',');
    }).join(';'));
  }
  if (game.dataIds.some((d) => QUEST_LEDGER_IDS.includes(d))) dependOnFile(path.join(resolveGamesRoot(), QUESTS_REL));
}

/** The combat lab's tables for the game, keyed by table, or undefined when no data id declares a combat lab. */
export function combatTables(game: FloorGame): { gameId: string; tables: Partial<Record<CombatTableKey, CombatRows>> } | undefined {
  dependOnCombatLab(game);
  return perRead(game, 'combat-lab', () => {
    for (const id of game.dataIds) {
      const lab = labSources(id);
      if (!lab) continue;
      const read = readCombatLab(id, { ...lab.cfg, telemetryDirs: [] }, lab.set.selected.filter((d) => !d.telemetryDirs), lab.set.pickable, 'auto', game.now);
      const tables: Partial<Record<CombatTableKey, CombatRows>> = {};
      for (const t of read.tables) if (t.state === 'ok') tables[t.key] = t.rows;
      return { gameId: id, tables };
    }
    return undefined;
  });
}

/** Game ids that own a quest ledger today (`GET /api/games/[gameId]/quests` answers for these only). */
export const QUEST_LEDGER_IDS: readonly string[] = ['gtai'];

export type LedgerQuest = ReturnType<typeof contractsLedger>[number];

/** The ledger's whole content as text, derived from the quest folders now (its own derivation instant held still). */
function ledgerStamp(): string {
  try { return JSON.stringify(contractsLedger(undefined, new Date(0))); } catch (e) { return e instanceof Error ? e.message : 'unreadable'; }
}

export function questLedger(game: FloorGame): { gameId: string; quests: LedgerQuest[] } | undefined {
  const id = game.dataIds.find((d) => QUEST_LEDGER_IDS.includes(d));
  if (!id) return undefined;
  dependOn('quest-ledger', ledgerStamp);
  return perRead(game, 'quest-ledger', () => {
    try {
      return { gameId: id, quests: contractsLedger() };
    } catch {
      return undefined;
    }
  });
}

export interface VoiceLineRow {
  gameId: string; questId: string; lineId: string; speaker: string; text: string | null; lineClass: string | null;
  beatId: string | null; beatTitle: string | null; questOrder: number | null; lineOrder: number | null;
}

/** Voice lines of every data id, in quest then line order: the ones a quest still has (`present`). */
export function voiceLines(game: FloorGame): VoiceLineRow[] {
  if (!hasTable(game.db, 'voice_lines')) return [];
  return game.db.prepare(`SELECT gameId, questId, lineId, speaker, text, lineClass, beatId, beatTitle, questOrder, lineOrder
    FROM voice_lines WHERE gameId IN (${marks(game.dataIds)}) AND present = 1 ORDER BY questOrder, lineOrder`).all(...game.dataIds) as VoiceLineRow[];
}

/** A line is a line of its quest: two quests may use the same line id. */
export const takeKey = (questId: string, lineId: string): string => `${questId}\u0000${lineId}`;

/** `takeKey` -> { n takes, ok approved takes }. */
export function voiceTakes(game: FloorGame): Map<string, { n: number; ok: number }> {
  if (!hasTable(game.db, 'voice_takes')) return new Map();
  const rows = game.db.prepare(`SELECT questId, lineId, count(*) AS n, sum(verdict = 'approved') AS ok FROM voice_takes
    WHERE gameId IN (${marks(game.dataIds)}) GROUP BY questId, lineId`).all(...game.dataIds) as { questId: string; lineId: string; n: number; ok: number | null }[];
  return new Map(rows.map((r) => [takeKey(r.questId, r.lineId), { n: r.n, ok: r.ok ?? 0 }]));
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
