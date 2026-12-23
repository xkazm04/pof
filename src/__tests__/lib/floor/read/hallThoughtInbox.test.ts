/** A session thought's inbox items in the Hall: the owner is asked once, on the thought, and told what is unread. */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const AT = NOW.toISOString();
const LATER = '2026-12-28T12:00:00.000Z';
const G = 'gtai';
const T = 't-0000000a';
let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
});
afterEach(() => { db.close(); });

const thought = (state: string, worker: string) => db.prepare(`INSERT INTO gs_thoughts
  (game_id, id, kind, text, title, room, state, part_index, work_run_id, fitting, turns, created_at, updated_at, worker)
  VALUES (?, ?, 'quest', 'text', 'A chase', 'story', ?, 0, '', 0, 0, ?, ?, ?)`).run(G, T, state, AT, AT, worker);
const item = (id: string, state: string, at = AT, note: string | null = null) => db.prepare(`INSERT INTO gs_inbox
  (game_id, id, kind, payload_json, state, created_at, expires_at, settled_note) VALUES (?, ?, 'thought', ?, ?, ?, ?, ?)`)
  .run(G, id, JSON.stringify({ thoughtId: T, event: 'sent', applied: 'Sent a thought to your session: A chase' }), state, at, LATER, note);

function read() {
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  const all = buildOperations(g.data).operations as unknown as (Record<string, unknown> & { id: string; needs: string })[];
  return { thought: all.find((o) => o.id === `${G}:thought:${T}`)!, items: all.filter((o) => o.kind === 'inbox') };
}
const links = { thought: `${G}:thought:${T}` };

it('says that the session has not read what was sent', () => {
  thought('running', 'session');
  item('ib-1', 'pending');
  expect(read().thought).toMatchObject({ worker: 'session', unread: true });
  db.prepare("UPDATE gs_inbox SET state = 'applied'").run();
  expect(read().thought.unread).toBeUndefined();
});

it('an expired item points at the interrupted thought and only the thought waits', () => {
  thought('interrupted', 'session');
  item('ib-1', 'expired');
  const r = read();
  expect(r.items[0]).toMatchObject({ needs: 'none', open: false, links, note: 'No session read it within 7 days. The thought is interrupted and waits for Resume; open it.' });
  expect(r.thought.needs).toBe('review');
});

it('a failed item does not ask beside the stuck thought, nor after the thought moved on', () => {
  thought('stuck', 'session');
  item('ib-1', 'failed');
  expect(read().items[0]).toMatchObject({ needs: 'none', open: false, note: 'Your session could not work it. The thought is stuck and waits for you; open it.' });
  db.prepare("UPDATE gs_thoughts SET state = 'done'").run();
  expect(read().items[0]).toMatchObject({ needs: 'none', note: 'Your session could not work it. The thought has moved on; nothing to do.' });
});

it('a newer item of the same thought replaces a failed one', () => {
  thought('running', 'session');
  item('ib-1', 'failed');
  item('ib-2', 'pending', '2026-12-21T12:00:01.000Z');
  expect(read().items[0]).toMatchObject({ needs: 'none', note: 'replaced by a newer item of this thought; nothing to do' });
});
