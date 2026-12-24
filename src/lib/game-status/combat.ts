/**
 * Server-only: the combat tests a game handed over. A row is a POINTER to a result file (`gs_combat`): the numbers stay in the
 * game's folder and are read from it live (`@/lib/floor/read/combat`), so no figure is ever typed into a call.
 *
 *  - `recordCombat`: `{ id, title, file, note?, by? }`. The file is read once; one that is missing or can not be read is refused.
 *  - `removeCombat`: `{ id, reason, by? }`. The row is marked, not erased; recording the id again brings it back.
 */
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { runParse } from '@pof-std/contracts';
import { readCombatFile } from '@/lib/floor/read/combat/file';
import { placesOf, type PlacesDeps } from '@/lib/floor/read/places';
import { getGameRecord } from './records';
import { RecordId } from './recordShape';
import { appendHistory, byOf, issuesText, refuse, run, touchMeta, type WriteOpts, type WriteResult } from './writes';

export interface CombatRow {
  game_id: string; id: string; title: string; file: string; note: string | null; by: string; created_at: string; updated_at: string;
  removed_at: string | null; removed_why: string | null;
}

export interface RecordCombatResult {
  id: string;
  /** What the file holds now. */
  weapons: number; enemies: number; views: string[]; measured: number; stillAlive: number; notMeasured: number;
  /** `record` values of the file that name no record of the game (the first 20). */
  recordsNotFound?: string[];
}

const Id = RecordId;
const RecordSchema = z.strictObject({
  id: Id, title: z.string().trim().min(1).max(120), file: z.string().trim().min(1).max(400), note: z.string().trim().max(600).optional(), by: z.string().optional(),
});
const RemoveSchema = z.strictObject({ id: Id, reason: z.string().trim().min(1).max(400), by: z.string().optional() });

/** The tests of a game that were not taken away, the newest written first. */
export const listCombat = (db: Database.Database, gameId: string): CombatRow[] =>
  db.prepare('SELECT * FROM gs_combat WHERE game_id = ? AND removed_at IS NULL ORDER BY updated_at DESC, id').all(gameId) as CombatRow[];

const rowOf = (db: Database.Database, gameId: string, id: string) => db.prepare('SELECT * FROM gs_combat WHERE game_id = ? AND id = ?').get(gameId, id) as CombatRow | undefined;

export function recordCombat(gameId: string, input: unknown, opts: WriteOpts & { places?: PlacesDeps } = {}): WriteResult<RecordCombatResult> {
  return run<RecordCombatResult>(gameId, opts, (db, at) => {
    const parsed = runParse(RecordSchema, input);
    if (!parsed.ok) return refuse(`${issuesText('', parsed.issues)}. Numbers go in a result file, not in the call: poof_status_guide { topic: "combat" }`);
    const x = parsed.value, by = byOf(x.by), file = x.file.replace(/\\/g, '/');
    const read = readCombatFile(gameId, file, opts.places ?? placesOf(gameId));
    if (!read.ok) return refuse(`${read.error}. Nothing was recorded`);
    const { raw } = read.data;
    const cells = raw.views.flatMap((v) => v.rows.flat());
    const lost = [...raw.weapons, ...raw.enemies].flatMap((s) => {
      if (!s.record) return [];
      const at2 = s.record.indexOf('/');
      return getGameRecord(db, gameId, s.record.slice(0, at2), s.record.slice(at2 + 1)) ? [] : [s.record];
    });
    const value: RecordCombatResult = {
      id: x.id, weapons: raw.weapons.length, enemies: raw.enemies.length, views: raw.views.map((v) => v.label),
      measured: cells.filter((c) => typeof c === 'number').length, stillAlive: cells.filter((c) => c === 'alive').length,
      notMeasured: cells.filter((c) => c === null).length, ...(lost.length ? { recordsNotFound: lost.slice(0, 20) } : {}),
    };
    const old = rowOf(db, gameId, x.id), note = x.note || null;
    if (old && !old.removed_at && old.title === x.title && old.file === file && old.note === note) return { value, changed: false };
    db.prepare(`INSERT INTO gs_combat (game_id, id, title, file, note, by, created_at, updated_at, removed_at, removed_why) VALUES (@game_id, @id, @title, @file, @note, @by, @at, @at, NULL, NULL)
      ON CONFLICT(game_id, id) DO UPDATE SET title = excluded.title, file = excluded.file, note = excluded.note, by = excluded.by, updated_at = excluded.updated_at, removed_at = NULL, removed_why = NULL`)
      .run({ game_id: gameId, id: x.id, title: x.title, file, note, by, at });
    touchMeta(db, gameId, at);
    appendHistory(db, gameId, at, { who: by, kind: 'records-set', what: `Combat lab: ${old && !old.removed_at ? 'changed' : 'recorded'} the test "${x.title}" (${file})` });
    return { value, changed: true };
  });
}

export function removeCombat(gameId: string, input: unknown, opts: WriteOpts = {}): WriteResult<{ id: string }> {
  return run(gameId, opts, (db, at) => {
    const parsed = runParse(RemoveSchema, input);
    if (!parsed.ok) return refuse(issuesText('', parsed.issues));
    const x = parsed.value, by = byOf(x.by), old = rowOf(db, gameId, x.id);
    if (!old || old.removed_at) return refuse(`${gameId} has no recorded combat test "${x.id}"`, 404);
    db.prepare('UPDATE gs_combat SET removed_at = ?, removed_why = ? WHERE game_id = ? AND id = ?').run(at, x.reason, gameId, x.id);
    touchMeta(db, gameId, at);
    appendHistory(db, gameId, at, { who: by, kind: 'records-removed', what: `Combat lab: took away the test "${old.title}": ${x.reason}` });
    return { value: { id: x.id }, changed: true };
  });
}
