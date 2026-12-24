/**
 * The Hall reader and the owner's requests for a new round: they travel in the payload, a pending one keeps the question
 * with the agent, and it comes back with a new round or when the agent settles the request without one. Over a seeded
 * temporary database file.
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FloorHallSchema, type FloorHall } from '@/lib/floor/types';
import { buildHall } from '@/lib/floor/read/hall';
import { floorGame } from '@/lib/floor/read/game';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { ensureStudioTables } from '@/lib/decision-studio/studioDb';
import { buildDocket, queueOf, recordedNow } from '@/components/floor/hall/docket';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai';
const NOW = new Date('2026-12-21T12:00:00.000Z');
const T = (h: number) => `2026-12-21T0${h}:00:00.000Z`;
const ID = `${G}:look.art`;
let dir: string;
let db: Database.Database;

beforeEach(() => {
  dir = makeTempDir('poof-hall-req-');
  db = new Database(path.join(dir, 'pof.db'));
  ensureStatusTables(db);
  ensureStudioTables(db);
  const r = setMeta(G, { pitch: 'x' }, { db, now: NOW });
  if (!r.ok) throw new Error(r.error);
  db.prepare("INSERT INTO studio_explorations (id, game_id, dimension, question, state, picked_variant_id, created_at, updated_at) VALUES ('ex-1', ?, 'look.art', 'Which look?', 'exploring', NULL, ?, ?)").run(G, T(1), T(1));
  round(1, T(1));
});
afterEach(() => { db.close(); fs.unlinkSync(path.join(dir, 'pof.db')); });

function round(n: number, at: string): void {
  db.prepare("INSERT INTO studio_rounds (id, exploration_id, n, direction, council_run_id, by, blind, created_at) VALUES (?, 'ex-1', ?, 'try', NULL, 'agent', 0, ?)").run(`r-${n}`, n, at);
  db.prepare("INSERT INTO studio_variants (id, round_id, position, label, kind, summary, body, files_json, source_json, verdict, note) VALUES (?, ?, 0, 'A', 'text', 'Riso', NULL, NULL, NULL, 'none', NULL)").run(`v-${n}`, `r-${n}`);
}
function ask(id: string, at: string, direction: string): void {
  db.prepare("INSERT INTO studio_requests (id, game_id, exploration_id, direction, kind, state, created_at, settled_at, note) VALUES (?, ?, 'ex-1', ?, NULL, 'pending', ?, NULL, NULL)").run(id, G, direction, at);
}
const settle = (id: string, state: 'done' | 'failed', note: string | null, at: string) =>
  db.prepare('UPDATE studio_requests SET state = ?, note = ?, settled_at = ? WHERE id = ?').run(state, note, at, id);

/** What a page freshly loaded would hold: the parsed payload, with no session memory. */
function load(): FloorHall {
  const snapshot = buildSnapshot(G, NOW, { db });
  const game = floorGame(G, { db, now: NOW, root: null, snapshot });
  if (!game.ok) throw new Error(JSON.stringify(game.error));
  return FloorHallSchema.parse(buildHall(game.data, { demo: false, exploreDir: dir, lanes: (id) => ({ gameId: id, readAt: '', configured: false, reason: 'none', roots: [] }) }));
}
function seen() {
  const hall = load();
  const d = buildDocket(hall, null);
  const e = d.byId.get(ID)!;
  return { hall, d, e, ex: hall.explorations[0], queued: queueOf(d, new Set()).some((x) => x.id === ID) };
}

describe('a requested round', () => {
  it('waits for the owner before anything is asked, with no requests', () => {
    const s = seen();
    expect(s.ex.requests).toEqual([]);
    expect(s.queued).toBe(true);
  });

  it('stays with the agent after a reload, and can still be opened', () => {
    ask('rq-1', T(2), 'Make it darker');
    const s = seen();
    expect(s.ex.studioStatus).toBe('with-agent');
    expect(s.ex.requests).toEqual([{ id: 'rq-1', state: 'pending', direction: 'Make it darker', createdAt: T(2) }]);
    expect(s.queued).toBe(false);
    expect(s.e).toMatchObject({ waiting: false, bucket: 'With the agent', state: 'With the agent' });
    expect(s.e.sub).toContain('With the agent');
    expect(s.e.exploration?.state).toBe('exploring');
  });

  it('a running council keeps it away too', () => {
    db.exec('CREATE TABLE IF NOT EXISTS council_runs (id TEXT PRIMARY KEY, origin TEXT, state TEXT, out_dir TEXT, created_at TEXT, ended_at TEXT)');
    const cols = db.prepare('PRAGMA table_info(council_runs)').all() as { name: string }[];
    expect(cols.map((c) => c.name)).toContain('origin');
    db.prepare("INSERT INTO council_runs (id, origin, state, out_dir, created_at) VALUES ('cr-1', 'studio:ex-1', 'running', '', '2026-12-21T02:00:00.000Z')").run();
    expect(seen().e).toMatchObject({ waiting: false, state: 'Council working', bucket: 'With the agent' });
  });

  it('comes back when a round arrives, even before the request is settled', () => {
    ask('rq-1', T(2), 'Darker');
    round(2, T(3));
    const s = seen();
    expect(s.ex.studioStatus).toBe('new-round');
    expect(s.e).toMatchObject({ waiting: true, bucket: 'New rounds' });
  });

  it.each([['failed', 'Not possible with these assets'], ['done', 'The second one already is darker']] as const)(
    'comes back when the agent settles it as %s without a round, with the reply', (state, note) => {
      ask('rq-1', T(2), 'Darker');
      settle('rq-1', state, note, T(3));
      const s = seen();
      expect(s.ex.studioStatus).toBe('waiting-on-you');
      expect(s.ex.requests[0]).toMatchObject({ state, agentReply: note, settledAt: T(3) });
      expect(s.queued).toBe(true);
      // The page that sent the request lets the question back into its queue.
      expect(recordedNow(s.d, [{ entryId: ID, action: 'Request new round', at: T(2), decides: false }]).has(ID)).toBe(false);
    });

  it('stays recorded in the session while the request is pending', () => {
    ask('rq-1', T(2), 'Darker');
    const s = seen();
    expect(recordedNow(s.d, [{ entryId: ID, action: 'Request new round', at: T(2), decides: false }]).has(ID)).toBe(true);
  });
});
