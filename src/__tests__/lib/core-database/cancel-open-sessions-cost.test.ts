/**
 * Leaving a project cancels its open sessions. For every session ever started there, the query went
 * through the whole log again to see whether it had ended, on the one connection every request shares.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { getDb } from '@/lib/db';
import { cancelOpenSessions, getSessionLog, logSessionEvent } from '@/lib/session-log-db';

const PROJECT = 'C:/x/cancel-cost';
const log = (tabId: string, event: 'started' | 'completed') =>
  logSessionEvent({ tabId, sessionKey: 'k', moduleId: 'arpg-combat', projectPath: PROJECT, event });

beforeEach(() => { getDb().prepare('DELETE FROM session_log').run(); });
afterEach(() => vi.restoreAllMocks());

it('reads the log once, however many sessions the project has had', () => {
  log('a', 'started'); log('a', 'completed'); log('a', 'started');
  log('b', 'started'); log('b', 'completed');

  const statements: string[] = [];
  const db = getDb();
  const prepare = db.prepare.bind(db);
  vi.spyOn(db, 'prepare').mockImplementation(((sql: string) => {
    statements.push(sql);
    return prepare(sql) as Database.Statement;
  }) as typeof db.prepare);
  expect(cancelOpenSessions(PROJECT)).toBe(1);
  vi.restoreAllMocks();

  const select = statements.find((s) => /^\s*SELECT/.test(s))!;
  const plan = (db.prepare(`EXPLAIN QUERY PLAN ${select}`).all(PROJECT) as { detail: string }[]).map((p) => p.detail);
  expect(plan.filter((p) => p.includes('CORRELATED'))).toEqual([]);
  expect(getSessionLog(PROJECT)[0]).toMatchObject({ tabId: 'a', event: 'cancelled' });
});
