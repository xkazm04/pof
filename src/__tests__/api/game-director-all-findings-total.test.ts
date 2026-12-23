/**
 * GET /api/game-director?action=all-findings answers the newest findings of every session, up to a cap. A caller that counts
 * them has to know when the list is cut, so the answer carries how many there are. Throwaway database.
 */
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-gd-all-findings-${process.pid}-${Date.now()}.db`;
});

import { GET } from '@/app/api/game-director/route';
import { addFinding, createSession } from '@/lib/game-director-db';
import type { PlaytestFinding } from '@/types/game-director';

const read = async () => (await (await GET(new Request('http://localhost/api/game-director?action=all-findings'))).json()).data;

const add = (sessionId: string, from: number, to: number) => {
  for (let i = from; i < to; i++) {
    addFinding({
      id: `f-${i}`, sessionId, category: 'gameplay-feel', severity: 'low', title: `finding ${i}`, description: '',
      relatedModule: null, screenshotRef: null, gameTimestamp: null, suggestedFix: '', confidence: null, confidenceBasis: null,
      createdAt: new Date().toISOString(), triageStatus: 'active', triageNote: '', snoozedUntil: null, fixDispatchedAt: null,
    } satisfies PlaytestFinding);
  }
};

describe('game-director: findings of every session', () => {
  it('says how many there are when the list is cut', async () => {
    createSession('s1', 's1', '', { testCategories: ['combat'], maxPlaytimeMinutes: 5, screenshotIntervalSeconds: 10, aggressiveMode: false, prioritySystems: [] });
    add('s1', 0, 3);
    const few = await read();
    expect({ total: few.total, listed: few.findings?.length }).toEqual({ total: 3, listed: 3 });

    add('s1', 3, 201);
    const many = await read();
    expect({ total: many.total, listed: many.findings.length }).toEqual({ total: 201, listed: 200 });
    // The one left out is the oldest, also when all were written within a second.
    expect(many.findings[0].id).toBe('f-200');
    expect(many.findings.some((f: PlaytestFinding) => f.id === 'f-0')).toBe(false);
  });
});
