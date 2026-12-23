/**
 * The CLI session log: what started, finished or was cancelled per project. `created_at` has one-second
 * resolution, so events of the same second need the row id to come back newest first.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db';
import { cancelOpenSessions, getModuleSessionLog, getSessionLog, logSessionEvent } from '@/lib/session-log-db';
import type { SessionLogEvent } from '@/types/session-log';

const PROJECT = 'C:/x/session-log';
const log = (tabId: string, event: SessionLogEvent, projectPath = PROJECT) =>
  logSessionEvent({ tabId, sessionKey: `k-${tabId}`, moduleId: 'arpg-combat', projectPath, event });

beforeEach(() => { getDb().prepare('DELETE FROM session_log').run(); });

describe('session log', () => {
  it('stores an event and reads it back', () => {
    const entry = logSessionEvent({
      tabId: 't', sessionKey: 'k', moduleId: 'arpg-combat', projectPath: PROJECT, event: 'completed',
      success: false, promptPreview: 'Fix it', durationMs: 12,
    });
    expect(entry).toMatchObject({ tabId: 't', event: 'completed', success: false, promptPreview: 'Fix it', durationMs: 12 });
    expect(getSessionLog(PROJECT)).toEqual([entry]);
    expect(log('t', 'started').success).toBeNull();
  });

  it('lists events of the same second newest first, by project and by module', () => {
    const ids = [log('a', 'started'), log('a', 'completed'), log('b', 'started')].map((e) => e.id);
    getDb().prepare("UPDATE session_log SET created_at = '2026-01-01 00:00:00'").run();
    const newestFirst = [...ids].reverse();
    expect(getSessionLog(PROJECT).map((e) => e.id)).toEqual(newestFirst);
    expect(getModuleSessionLog('arpg-combat').map((e) => e.id)).toEqual(newestFirst);
    expect(getSessionLog(PROJECT, 1).map((e) => e.id)).toEqual([ids[2]]);
  });

  it('cancels the open sessions of one project, once', () => {
    log('done', 'started'); log('done', 'completed');
    log('open', 'started');
    log('elsewhere', 'started', 'C:/x/other');
    expect(cancelOpenSessions(PROJECT)).toBe(1);
    expect(getSessionLog(PROJECT)[0]).toMatchObject({ tabId: 'open', event: 'cancelled', success: false });
    expect(cancelOpenSessions(PROJECT)).toBe(0);
    expect(getSessionLog('C:/x/other').map((e) => e.event)).toEqual(['started']);
  });
});
