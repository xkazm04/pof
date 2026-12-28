/**
 * The server, the scripts and a second Poof write to one file. A transaction that looks first and writes after must hold
 * the write lock from its first look: without it, a commit of another process in between makes SQLite refuse the write at
 * once ("database is locked", with no wait), and the owner's click is lost.
 */
import { afterAll, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { handOff } from '@/lib/decision-studio/floorPlanHandoff';
import { subscribeStatus } from '@/lib/game-status/events';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { expireInbox, run, setMeta } from '@/lib/game-status/writes';

const G = `gs-lock-${process.pid}`;
const other = new Database(getStatusDb().name, { timeout: 0 });
afterAll(() => other.close());

describe('two writers on one file', () => {
  it('a write that looks first keeps the other one out until it has written', () => {
    expect(setMeta(G, { pitch: 'Before' }, {})).toMatchObject({ ok: true });
    let rival = 'never ran';
    const mine = run(G, {}, (db, at) => {
      db.prepare('SELECT pitch FROM gs_meta WHERE game_id = ?').get(G);
      try {
        other.prepare('UPDATE gs_meta SET engine = ? WHERE game_id = ?').run('Godot', G);
        rival = 'wrote first';
      } catch (e) {
        rival = (e as { code?: string }).code ?? String(e);
      }
      db.prepare('UPDATE gs_meta SET pitch = ?, updated_at = ? WHERE game_id = ?').run('After', at, G);
      return { value: null, changed: true };
    });
    expect({ rival, mine }).toMatchObject({ rival: 'SQLITE_BUSY', mine: { ok: true } });
  });

  it('a read of the inbox with nothing to expire waits for nobody', () => {
    other.exec('BEGIN IMMEDIATE');
    try {
      const started = performance.now();
      expect(expireInbox(new Date(), { gameId: G })).toEqual({ ok: true, data: { expired: [] } });
      expect(performance.now() - started).toBeLessThan(1_000);
    } finally {
      other.exec('ROLLBACK');
    }
  });
});

it('a page is told once, when everything it will read is there', () => {
  const game = `${G}-handoff`;
  const seen: number[] = [];
  const off = subscribeStatus(game, Number.MAX_SAFE_INTEGER, () => {
    seen.push((other.prepare('SELECT count(*) AS n FROM studio_requests WHERE game_id = ?').get(game) as { n: number }).n);
  });
  expect(handOff(game)).toMatchObject({ ok: true });
  off();
  expect(seen).toEqual([1]);
});
