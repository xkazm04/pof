/**
 * Server-only: the tests of quests an agent records (`addEvidence` with `quest`), stored as a decision's checks are
 * and read by the same proof rule (`./proof`). They have a table of their own, so a quest's test is never a
 * decision's check, a failed check in the Hall or part of a count. The newest report of a quest is the one that speaks.
 */
import type Database from 'better-sqlite3';
import { floorGame } from '@/lib/floor/read/game';
import { hasTable, marks } from '@/lib/floor/read/game';
import { questLedgerId } from '@/lib/floor/read/sources';
import { listQuestIds } from '@/lib/games/quests/questCopies';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { closeGameId } from './gameRefusal';
import { fileReader, unprovenReasons } from './proof';
import { stampRef } from './stamps';
import type { EvidenceRow } from './statusDb';
import { appendHistory, byOf, evidenceOf, refuse, run, touchMeta, type WriteOpts, type WriteResult } from './writes';

export type QuestReport = EvidenceRow & { quest: string };

export interface QuestEvidenceInput { quest: string; dimension?: unknown; name: string; runRef?: string; checked?: string; passed: boolean; by?: string }

/** The newest report of each quest, of any of the game's ids. */
export function questReports(db: Database.Database, gameIds: readonly string[]): Map<string, QuestReport> {
  if (!hasTable(db, 'gs_quest_evidence')) return new Map();
  const rows = db.prepare(`SELECT *, quest AS dimension FROM gs_quest_evidence WHERE game_id IN (${marks(gameIds)}) ORDER BY at, rowid`).all(...gameIds) as QuestReport[];
  return new Map(rows.map((r) => [r.quest, r]));
}

/** The quest the write means, when the game has it; else a refusal naming the near ones. */
function questOf(db: Database.Database, gameId: string, quest: unknown): string {
  const game = floorGame(gameId, { db, snapshot: null });
  if (!game.ok) return refuse(game.error.error, 404);
  if (!questLedgerId(game.data)) return refuse(`${gameId} has no quest files, so there is no quest to record a test of`, 404);
  const ids = listQuestIds(resolveGamesRoot());
  if (typeof quest === 'string' && ids.includes(quest)) return quest;
  const close = typeof quest === 'string' ? closeGameId(quest, ids) ?? ids.find((id) => quest && (id.includes(quest) || quest.includes(id))) : undefined;
  return refuse(`no quest ${JSON.stringify(quest)} in ${gameId}.${close ? ` Did you mean "${close}"?` : ''} Its quests: ${ids.slice(0, 12).join(', ') || 'none'}${ids.length > 12 ? ` and ${ids.length - 12} more` : ''}`, 404);
}

export function addQuestEvidence(gameId: string, input: QuestEvidenceInput, opts: WriteOpts = {}): WriteResult<{ historyId: number; notProven?: string }> {
  const stamp = stampRef(gameId, input?.runRef, opts.places);
  return run(gameId, opts, (db, at) => {
    if (input.dimension !== undefined) refuse('addEvidence takes exactly one of dimension and quest');
    const quest = questOf(db, gameId, input.quest);
    const ev = evidenceOf(input, '');
    const who = byOf(input.by);
    touchMeta(db, gameId, at);
    db.prepare(`INSERT INTO gs_quest_evidence (game_id, quest, name, run_ref, checked, passed, at, file_path, file_home, file_size, file_mtime, file_hash, file_commit)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(gameId, quest, ev.name, ev.runRef ?? null, ev.checked ?? null, ev.passed ? 1 : 0, at,
      stamp?.path ?? null, stamp?.home ?? null, stamp?.size ?? null, stamp?.mtime ?? null, stamp?.hash ?? null, stamp?.commit ?? null);
    const historyId = appendHistory(db, gameId, at, { who, kind: 'evidence-added', what: `Quest test ${ev.passed ? 'passed' : 'failed'}: ${ev.name} (quest ${quest})${ev.runRef ? ` ${ev.runRef}` : ''}` });
    const stored = questReports(db, [gameId]).get(quest);
    const why = ev.passed && stored ? unprovenReasons([stored], true, fileReader(gameId, opts.places)) : [];
    return {
      value: { historyId, ...(why.length ? { notProven: `Recorded, but not proven yet. ${why.join(' ')} The quest reads as reported until runRef names a report or log file in the game's folder or Poof's.` } : {}) },
      changed: true,
    };
  });
}
