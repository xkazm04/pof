/**
 * Council persistence: `council_runs` and `council_outputs` on the shared `getDb()` connection
 * (the `statusDb.ts` pattern: one accessor, one-time DDL per live handle). Rows hold the
 * full truth, seat identity included; blind stripping happens in the runner's read path.
 */
import type Database from 'better-sqlite3';
import { getDb } from '@/lib/db';
import { addMissingColumns } from '@/lib/db-utils';
import type {
  CouncilBrief, CouncilMode, CouncilOutput, CouncilRun, OutputKind, OutputState, RunState, Seat,
} from '@/lib/council/types';

let readyDb: Database.Database | null = null;

function ensureTables(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS council_runs (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      brief TEXT NOT NULL,
      seats TEXT NOT NULL,
      blind INTEGER NOT NULL DEFAULT 0,
      revealed_at TEXT,
      origin TEXT NOT NULL,
      out_dir TEXT NOT NULL,
      state TEXT NOT NULL,
      created_at TEXT NOT NULL,
      ended_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_council_runs_origin ON council_runs(origin, created_at);
    CREATE INDEX IF NOT EXISTS idx_council_runs_created ON council_runs(created_at);
    CREATE TABLE IF NOT EXISTS council_outputs (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      label TEXT NOT NULL,
      state TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT,
      files TEXT,
      scores TEXT,
      error TEXT,
      started_at TEXT,
      ended_at TEXT,
      usage TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_council_outputs_run ON council_outputs(run_id, label);
  `);
  // Columns added after the first release (WPf, 2026-12-18): partial outputs and seat transcripts.
  addMissingColumns(db, 'council_outputs', { partial: 'INTEGER', log: 'TEXT' });
  // The server process that works on the run (2026-12-23), so a second server on this database does not call it orphaned.
  addMissingColumns(db, 'council_runs', { owner_pid: 'INTEGER' });
}

export function getCouncilDb(): Database.Database {
  const db = getDb();
  if (readyDb !== db) {
    ensureTables(db);
    readyDb = db;
  }
  return db;
}

interface RunRow {
  id: string; mode: string; brief: string; seats: string; blind: number; revealed_at: string | null;
  origin: string; out_dir: string; state: string; created_at: string; ended_at: string | null;
}
interface OutputRow {
  id: string; run_id: string; seat_id: string; label: string; state: string; kind: string; text: string | null;
  files: string | null; scores: string | null; error: string | null; started_at: string | null; ended_at: string | null; usage: string | null;
  partial: number | null; log: string | null;
}

function parse<T>(s: string | null): T | undefined {
  if (s === null) return undefined;
  try {
    return JSON.parse(s) as T;
  } catch {
    return undefined;
  }
}

function toOutput(r: OutputRow): CouncilOutput {
  const files = parse<string[]>(r.files);
  const scores = parse<CouncilOutput['scores']>(r.scores);
  const usage = parse<CouncilOutput['usage']>(r.usage);
  return {
    id: r.id,
    runId: r.run_id,
    seatId: r.seat_id,
    label: r.label,
    state: r.state as OutputState,
    kind: r.kind as OutputKind,
    ...(r.text !== null ? { text: r.text } : {}),
    ...(files ? { files } : {}),
    ...(scores ? { scores } : {}),
    ...(r.error !== null ? { error: r.error } : {}),
    ...(r.partial === 1 ? { partial: true } : {}),
    ...(r.log !== null && r.log !== undefined ? { log: r.log } : {}),
    ...(r.started_at !== null ? { startedAt: r.started_at } : {}),
    ...(r.ended_at !== null ? { endedAt: r.ended_at } : {}),
    ...(usage ? { usage } : {}),
  };
}

function toRun(r: RunRow, outputs: CouncilOutput[]): CouncilRun {
  return {
    id: r.id,
    mode: r.mode as CouncilMode,
    brief: parse<CouncilBrief>(r.brief) ?? { prompt: '', kind: 'text' },
    seats: parse<Seat[]>(r.seats) ?? [],
    blind: r.blind === 1,
    ...(r.revealed_at !== null ? { revealedAt: r.revealed_at } : {}),
    origin: r.origin,
    outDir: r.out_dir,
    state: r.state as RunState,
    createdAt: r.created_at,
    ...(r.ended_at !== null ? { endedAt: r.ended_at } : {}),
    outputs,
  };
}

/** Insert a run and its outputs in one transaction. */
export function insertRun(run: CouncilRun, ownerPid: number = process.pid): void {
  const db = getCouncilDb();
  const insRun = db.prepare(`INSERT INTO council_runs (id, mode, brief, seats, blind, revealed_at, origin, out_dir, state, created_at, ended_at, owner_pid)
    VALUES (@id, @mode, @brief, @seats, @blind, @revealed_at, @origin, @out_dir, @state, @created_at, @ended_at, @owner_pid)`);
  const insOut = db.prepare(`INSERT INTO council_outputs (id, run_id, seat_id, label, state, kind, text, files, scores, error, started_at, ended_at, usage)
    VALUES (@id, @run_id, @seat_id, @label, @state, @kind, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`);
  db.transaction(() => {
    insRun.run({
      id: run.id, mode: run.mode, brief: JSON.stringify(run.brief), seats: JSON.stringify(run.seats), blind: run.blind ? 1 : 0,
      revealed_at: run.revealedAt ?? null, origin: run.origin, out_dir: run.outDir, state: run.state, created_at: run.createdAt,
      ended_at: run.endedAt ?? null, owner_pid: ownerPid,
    });
    for (const o of run.outputs) insOut.run({ id: o.id, run_id: run.id, seat_id: o.seatId, label: o.label, state: o.state, kind: o.kind });
  }).immediate();
}

/** True when a run was ever given this folder. Windows names the same folder in any case. */
export function outDirUsed(outDir: string): boolean {
  const match = process.platform === 'win32' ? 'lower(out_dir) = lower(?)' : 'out_dir = ?';
  return getCouncilDb().prepare(`SELECT 1 FROM council_runs WHERE ${match} LIMIT 1`).get(outDir) !== undefined;
}

/** The process that started a run; null on a run from before it was recorded. */
export function runOwnerPid(id: string): number | null {
  const r = getCouncilDb().prepare('SELECT owner_pid FROM council_runs WHERE id = ?').get(id) as { owner_pid: number | null } | undefined;
  return r?.owner_pid ?? null;
}

export type OutputPatch = Partial<Pick<CouncilOutput, 'state' | 'text' | 'files' | 'scores' | 'error' | 'partial' | 'log' | 'startedAt' | 'endedAt' | 'usage'>>;

export function updateOutput(id: string, patch: OutputPatch): void {
  const cols: string[] = [];
  const vals: Record<string, unknown> = { id };
  const set = (col: string, v: unknown): void => {
    cols.push(`${col} = @${col}`);
    vals[col] = v;
  };
  if (patch.state !== undefined) set('state', patch.state);
  if (patch.text !== undefined) set('text', patch.text);
  if (patch.files !== undefined) set('files', JSON.stringify(patch.files));
  if (patch.scores !== undefined) set('scores', JSON.stringify(patch.scores));
  if (patch.error !== undefined) set('error', patch.error);
  if (patch.partial !== undefined) set('partial', patch.partial ? 1 : null);
  if (patch.log !== undefined) set('log', patch.log);
  if (patch.startedAt !== undefined) set('started_at', patch.startedAt);
  if (patch.endedAt !== undefined) set('ended_at', patch.endedAt);
  if (patch.usage !== undefined) set('usage', JSON.stringify(patch.usage));
  if (cols.length === 0) return;
  getCouncilDb().prepare(`UPDATE council_outputs SET ${cols.join(', ')} WHERE id = @id`).run(vals);
}

/** Fail every output of a run that has not finished, with one reason. */
export function failOpenOutputs(runId: string, error: string, endedAt: string): void {
  getCouncilDb()
    .prepare(`UPDATE council_outputs SET state = 'failed', error = COALESCE(error, @error), ended_at = @ended_at
      WHERE run_id = @run_id AND state IN ('pending', 'running')`)
    .run({ run_id: runId, error, ended_at: endedAt });
}

export function updateRunState(id: string, state: RunState, endedAt?: string): void {
  getCouncilDb().prepare('UPDATE council_runs SET state = ?, ended_at = COALESCE(?, ended_at) WHERE id = ?').run(state, endedAt ?? null, id);
}

export function setRevealed(id: string, at: string): void {
  getCouncilDb().prepare('UPDATE council_runs SET revealed_at = COALESCE(revealed_at, ?) WHERE id = ?').run(at, id);
}

function outputsOf(runId: string): CouncilOutput[] {
  const rows = getCouncilDb().prepare('SELECT * FROM council_outputs WHERE run_id = ? ORDER BY length(label), label').all(runId) as OutputRow[];
  return rows.map(toOutput);
}

/** The full stored run (seat identity included), or undefined. */
export function readRun(id: string): CouncilRun | undefined {
  const row = getCouncilDb().prepare('SELECT * FROM council_runs WHERE id = ?').get(id) as RunRow | undefined;
  return row ? toRun(row, outputsOf(row.id)) : undefined;
}

/** Runs newest first, optionally for one origin. */
export function readRuns(opts: { origin?: string; limit?: number } = {}): CouncilRun[] {
  const limit = Math.max(1, Math.min(opts.limit ?? 50, 200));
  const db = getCouncilDb();
  const rows = (opts.origin !== undefined
    ? db.prepare('SELECT * FROM council_runs WHERE origin = ? ORDER BY created_at DESC, rowid DESC LIMIT ?').all(opts.origin, limit)
    : db.prepare('SELECT * FROM council_runs ORDER BY created_at DESC, rowid DESC LIMIT ?').all(limit)) as RunRow[];
  return rows.map((r) => toRun(r, outputsOf(r.id)));
}
