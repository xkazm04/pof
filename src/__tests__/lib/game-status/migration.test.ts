/**
 * The eight-area upgrade of an existing store (`ensureStatusTables`): a `pof.status-snapshot/3`-era database, with
 * rows under the old ids and none of the new columns or tables, upgrades in place on first open. Runs on a private
 * in-memory database (tests may open one; app code never does, `db-containment.test.ts`).
 */
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { parseStatusSnapshot } from '@pof-std/contracts';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';

const G = 'gs-migrate';
const T0 = '2026-12-10T10:00:00.000Z';
const NOW = new Date('2026-12-17T10:00:00.000Z');

let mem: Database.Database | null = null;
afterEach(() => { mem?.close(); mem = null; });

/** A store as /3 left it: today's tables minus `gs_views` and the two meta columns, holding old-id rows. */
function legacyStore(): Database.Database {
  const db = new Database(':memory:');
  ensureStatusTables(db);
  db.exec('DROP TABLE gs_views; ALTER TABLE gs_meta DROP COLUMN launch_label; ALTER TABLE gs_meta DROP COLUMN milestones_json;');
  db.prepare('INSERT INTO gs_meta (game_id, pitch, onboarded_at, updated_at) VALUES (?, ?, ?, ?)').run(G, 'A keeper trades memories.', T0, T0);
  const decision = db.prepare(`INSERT INTO gs_decisions (game_id, dimension, state, answer, proposal, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  decision.run(G, 'production.milestones', 'proposed', null, 'Slice, demo, launch', 'docs/plan.md:4', T0);
  decision.run(G, 'production.budget', 'confirmed', '$10 a week', null, 'chat', T0);
  // Both the old and the new id: the new one is the newer truth and wins.
  decision.run(G, 'ship.budget', 'confirmed', '$20 a week', null, 'ui', T0);
  decision.run(G, 'knowhow.framework', 'confirmed', 'riso-noir', null, 'pof.game.json', T0);
  db.prepare(`INSERT INTO gs_problems (game_id, id, kind, dimension, severity, title, opened_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`)
    .run(G, 'p-tests', 'buildfail', 'knowhow.tests', 'blocked', 'The test suite does not run', T0);
  db.prepare(`INSERT INTO gs_evidence (game_id, dimension, name, passed, at) VALUES (?, ?, ?, 1, ?)`).run(G, 'knowhow.rules', 'Lint', T0);
  db.prepare(`INSERT INTO gs_inbox (id, game_id, created_at, kind, dimension, payload_json, state, expires_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`)
    .run('ib-1', G, T0, 'decide-for-me', 'production.budget', '{}', '2026-12-30T00:00:00.000Z');
  const history = db.prepare(`INSERT INTO gs_history (game_id, at, who, kind, dimension, what) VALUES (?, ?, ?, ?, ?, ?)`);
  history.run(G, T0, 'Claude Code', 'decision-proposed', 'production.milestones', 'Proposed: Milestones');
  history.run(G, T0, 'Claude Code', 'problem-opened', 'knowhow.tests', 'Problem found: The test suite does not run');
  history.run(G, T0, 'Claude Code', 'decision-confirmed', 'knowhow.framework', 'Confirmed: Framework');
  return db;
}

const rows = (db: Database.Database, sql: string) => db.prepare(sql).all(G);

describe('the eight-area upgrade', () => {
  it('moves every old id to the new one on first open; history stays as written and reads mapped', () => {
    mem = legacyStore();
    const historyBefore = rows(mem, 'SELECT * FROM gs_history WHERE game_id = ? ORDER BY id');
    ensureStatusTables(mem);

    const cols = (mem.prepare('PRAGMA table_info(gs_meta)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(['launch_label', 'milestones_json']));
    expect(mem.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'gs_views'`).get()).toBeTruthy();

    expect(rows(mem, 'SELECT dimension, answer, proposal FROM gs_decisions WHERE game_id = ? ORDER BY dimension')).toEqual([
      { dimension: 'knowhow.framework', answer: 'riso-noir', proposal: null },
      { dimension: 'ship.budget', answer: '$20 a week', proposal: null },
      { dimension: 'ship.milestones', answer: null, proposal: 'Slice, demo, launch' },
    ]);
    expect(rows(mem, 'SELECT dimension FROM gs_problems WHERE game_id = ?')).toEqual([{ dimension: 'tech.tests' }]);
    expect(rows(mem, 'SELECT dimension FROM gs_evidence WHERE game_id = ?')).toEqual([{ dimension: 'tech.tests' }]);
    expect(rows(mem, 'SELECT dimension FROM gs_inbox WHERE game_id = ?')).toEqual([{ dimension: 'ship.budget' }]);
    // The append-only table is untouched (its triggers would abort an UPDATE anyway).
    expect(rows(mem, 'SELECT * FROM gs_history WHERE game_id = ? ORDER BY id')).toEqual(historyBefore);

    const s = buildSnapshot(G, NOW, { db: mem })!;
    expect(parseStatusSnapshot(s)).toMatchObject({ ok: true });
    expect(s.dimensions['ship.milestones']).toMatchObject({ state: 'proposed', proposal: 'Slice, demo, launch', provenance: { source: 'docs/plan.md:4' } });
    expect(s.dimensions['ship.budget']).toMatchObject({ state: 'confirmed', answer: '$20 a week' });
    expect(s.dimensions['tech.tests']).toMatchObject({ state: 'blocked', provenance: { evidence: { name: 'Lint', passed: true } } });
    expect(Object.keys(s.dimensions).some((d) => d.startsWith('knowhow.') || d.startsWith('production.'))).toBe(false);
    expect(s.blockers).toEqual([expect.objectContaining({ id: 'p-tests', dimension: 'tech.tests', area: 'tech' })]);
    expect(s.areas.map((a) => a.id)).toEqual(['vision', 'play', 'story', 'systems', 'look', 'tech', 'ship', 'rights']);
    expect(s.inbox).toMatchObject({ pending: 1, pendingDimensions: ['ship.budget'] });
    expect(s.history.map((h) => h.dimension)).toEqual(['tech.engine', 'tech.tests', 'ship.milestones']);
    expect(s.views).toEqual({});
  });

  it('is idempotent: a second open changes nothing', () => {
    mem = legacyStore();
    ensureStatusTables(mem);
    const dump = () => ['gs_decisions', 'gs_problems', 'gs_evidence', 'gs_inbox', 'gs_history', 'gs_meta']
      .map((t) => rows(mem as Database.Database, `SELECT * FROM ${t} WHERE game_id = ? ORDER BY rowid`));
    const once = dump();
    ensureStatusTables(mem);
    expect(dump()).toEqual(once);
  });
});
