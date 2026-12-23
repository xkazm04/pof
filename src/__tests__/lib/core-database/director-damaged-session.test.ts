/**
 * SQLite's own JSON functions raise "malformed JSON" for the whole statement, and the row mappers
 * parsed bare, so one session with an unreadable summary broke the stats, the trend and every list.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-director-damaged-'));
process.env.POF_DB_PATH = path.join(DIR, 'pof.db');
const { getDb } = await import('@/lib/db');
const { logger } = await import('@/lib/logger');
const director = await import('@/lib/game-director-db');

const config = {} as Parameters<typeof director.createSession>[3];
const summary = (overallScore: number) => ({ overallScore }) as Parameters<typeof director.updateSessionSummary>[1];

beforeAll(() => {
  vi.spyOn(logger, 'error').mockImplementation(() => {});
  director.createSession('good', 'Good', '', { harnessRunId: 'run-1' } as unknown as typeof config);
  director.updateSessionSummary('good', summary(80), 1, 1, 0, 'external');
  director.createSession('bad', 'Bad', '', config);
  director.updateSessionSummary('bad', summary(10), 1, 1, 0, 'external');
  getDb().prepare("UPDATE game_director_sessions SET summary = '{bad', config = '{bad' WHERE id = 'bad'").run();
  director.addEvent({ id: 'ev', sessionId: 'good', timestamp: '2026-01-01T00:00:00.000Z', type: 'action', message: 'm' });
  getDb().prepare("UPDATE game_director_events SET data = '{bad' WHERE id = 'ev'").run();
});
afterAll(() => {
  vi.restoreAllMocks();
  getDb().close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

describe('one session whose stored summary can not be read', () => {
  it('stays in the list, without a score', () => {
    const list = director.listSessions();
    expect(list.map((s) => s.id).sort()).toEqual(['bad', 'good']);
    expect(list.find((s) => s.id === 'bad')).toMatchObject({ summary: null, config: {} });
  });
  it('leaves the average and the trend to the sessions that have a score', () => {
    expect(director.getDirectorStats()).toMatchObject({ totalSessions: 2, avgScore: 80, scoredSessions: 1 });
    expect(director.getHealthTrend().map((p) => p.sessionId)).toEqual(['good']);
  });
  it('does not stop the search for the session of a harness run, nor the timeline', () => {
    expect(director.getSessionByHarnessRun('run-1')?.id).toBe('good');
    expect(director.getSessionByHarnessRun('run-2')).toBeNull();
    expect(director.getEvents('good')).toHaveLength(1);
  });
});
