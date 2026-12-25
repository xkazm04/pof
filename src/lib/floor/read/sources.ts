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
import type { z } from 'zod';
import { LoreSchema, SurveySchema, type Lore, type Survey } from '@pof-std/contracts';
import { builtInGame } from '@/lib/games/registry';
import { gameRootFor } from '@/lib/games/gameRoot';
import { isBuiltInGameId } from '@/lib/games/registry';
import type { GameCombatLab } from '@/lib/games/types';
import { readLanesBoard } from '@/lib/games/runners/readRunners';
import { readCombatLab, type SourceDir } from '@/lib/games/combatLab/readCombatLab';
import { resolveSources } from '@/lib/games/combatLab/combatSources';
import type { CombatTable, CombatTableKey } from '@/lib/games/combatLab/combatTypes';
import { contractsLedger } from '@/lib/games/quests/questLedger';
import { getSpendDashboard } from '@/lib/cli-spend-db';
import { spendShare } from '@/lib/claude-terminal/spendShare';
import { floorDocRow, type FloorDoc } from '@/lib/game-status/floorWrites';
import { countLore } from '@/lib/game-status/loreCounts';
import { parseJsonWith } from '@/lib/floor/door';
import fs from 'node:fs';
import { questStamp } from '@/lib/games/quests/questStamp';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { fileStamp, dependOn } from './deps';
import { hasTable, marks, perRead, type FloorGame } from './game';
import { storeRead } from './storeRead';

export type CombatRows = CombatTable['rows'];

/** The lane board as the read models need it: lanes, folders and states, without asking git for commits (a process per lane). */
export const lanesOf = (id: Parameters<typeof readLanesBoard>[0]) => readLanesBoard(id, { git: () => '' });

/** The folders the combat lab reads for one id, or undefined when it declares none (or its asked source is gone). */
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
 * The game's own files a record builder may open by itself (not through `door` / `places`): the combat tables, every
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
  if (game.dataIds.some((d) => QUEST_LEDGER_IDS.includes(d))) dependOnQuests();
}

/**
 * The combat lab's tables for the game, keyed by table, or undefined when no data id declares a combat lab. `unread` names
 * the tables that are there and can not be read: their rooms stay and say so, they do not read as empty or absent.
 */
export function combatTables(game: FloorGame): { gameId: string; tables: Partial<Record<CombatTableKey, CombatRows>>; unread: ReadonlySet<CombatTableKey> } | undefined {
  dependOnCombatLab(game);
  return perRead(game, 'combat-lab', () => {
    for (const id of game.dataIds) {
      const lab = labSources(id);
      if (!lab) continue;
      const read = readCombatLab(lab.cfg, lab.set.selected);
      const tables: Partial<Record<CombatTableKey, CombatRows>> = {};
      for (const t of read) if (t.state === 'ok') tables[t.key] = t.rows;
      return { gameId: id, tables, unread: new Set(read.filter((t) => t.state === 'invalid').map((t) => t.key)) };
    }
    return undefined;
  });
}

/** The studio's model spend and what of it names these games, or undefined when its log can not be read (logged). */
export const modelSpend = (gameIds: readonly string[]) =>
  storeRead('the log of model runs', undefined, () => ({ ...getSpendDashboard(), share: spendShare(gameIds) }));

/** Game ids that own a quest ledger today (`GET /api/games/[gameId]/quests` answers for these only). */
export const QUEST_LEDGER_IDS: readonly string[] = ['gtai'];

export type LedgerQuest = ReturnType<typeof contractsLedger>[number];

/** Failed reads of the ledger: a read that failed is tried again, though no file of it changed. */
let ledgerFailures = 0;

/** The stamps of every file the ledger reads: nothing is read or checked to ask whether it changed. */
function ledgerStamp(): string {
  try { return `${ledgerFailures}\n${questStamp(resolveGamesRoot())}`; } catch (e) { return e instanceof Error ? e.message : 'unreadable'; }
}

/** Report every file a quest is read from (`questStamp`) as something this read depends on. */
export const dependOnQuests = (): void => dependOn('quest-ledger', ledgerStamp);

/** The game id whose quest ledger this game reads, or undefined when it has none. */
export const questLedgerId = (game: FloorGame): string | undefined => game.dataIds.find((d) => QUEST_LEDGER_IDS.includes(d));

/** The ledger's quests; undefined when the game has none, or (`questLedgerId` names one, the log says why) it could not be read. */
export function questLedger(game: FloorGame): { gameId: string; quests: LedgerQuest[] } | undefined {
  const id = questLedgerId(game);
  if (!id) return undefined;
  dependOnQuests();
  return perRead(game, 'quest-ledger', () => storeRead('the quest ledger', undefined, () => {
    try { return { gameId: id, quests: contractsLedger() }; } catch (e) { ledgerFailures++; throw e; }
  }));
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

/** `takeKey` -> { n takes, ok approved takes }. Whether an approval still counts is `l2/approvedVoice`'s answer. */
export function voiceTakes(game: FloorGame): Map<string, { n: number; ok: number }> {
  return perRead(game, 'voice-takes', () => countTakes(game));
}

function countTakes(game: FloorGame): Map<string, { n: number; ok: number }> {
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

/**
 * A document an agent wrote for the game: undefined when none was written, `'broken'` when one is stored that no longer
 * fits its contract (logged once). `what` names it in plain words. Parsed once per read.
 */
export function floorDoc<T>(game: FloorGame, doc: FloorDoc, what: string, schema: z.ZodType<T>): { data: T; by: string; at: string } | 'broken' | undefined {
  return perRead(game, `doc:${doc}`, () => {
    const row = floorDocRow(game.db, doc, game.id);
    if (!row) return undefined;
    return storeRead<{ data: T; by: string; at: string } | 'broken'>(`${what} stored for ${game.id}`, 'broken', () => {
      const r = parseJsonWith(schema, row.body_json);
      if (!r.ok) throw new Error(r.error);
      return { data: r.data, by: row.by, at: row.updated_at };
    });
  });
}

/** The stored lore, with its figures worked out from its rows (`loreCounts`), whatever was stored beside them. */
const loreDoc = (game: FloorGame) => perRead(game, 'lore-counted', () => {
  const d = floorDoc(game, 'lore', 'the lore', LoreSchema);
  return d && d !== 'broken' ? { ...d, data: countLore(d.data) } : d;
});

/** The agent-written lore of the game (`setLore`), or undefined when none can be read (`loreBroken` tells the two apart). */
export function storedLore(game: FloorGame): { lore: Lore; by: string; at: string } | undefined {
  const d = loreDoc(game);
  return d && d !== 'broken' ? { lore: d.data, by: d.by, at: d.at } : undefined;
}

/** What the owner reads where lore is stored but can not be shown. */
export const LORE_BROKEN = 'The lore stored for this game can no longer be read. Ask the agent to write it again.';
export const loreBroken = (game: FloorGame): boolean => loreDoc(game) === 'broken';

export function storedSurvey(game: FloorGame): Survey | undefined {
  const d = floorDoc(game, 'survey', 'the survey', SurveySchema);
  return d && d !== 'broken' ? d.data : undefined;
}
