/**
 * `GET /api/games/[gameId]/quests`: the ledger is derived from the quest folders on every read and writes nothing.
 * Non-GTAI games have no ledger.
 *
 * Containment: DB and games root are one throwaway temp folder. The guard verdict is injected.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import type { QuestVerdict } from '@/lib/games/gtai-quest/types';

const ROOT = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-contracts-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/pof.db`;
  process.env.POF_GAMES_ROOT = dir;
  delete process.env.POF_OPERATOR_TOKEN;
  return dir;
});
const inject = vi.hoisted(() => ({ verdict: null as QuestVerdict | null }));
vi.mock('@/lib/games/gtai-quest/assess', () => ({
  assessQuest: (subject: string) => inject.verdict ?? { subject, guards: [], blockedBy: [], blocked: false },
}));
vi.mock('@/lib/games/gtai-quest/loadContext', () => ({
  loadQuestContext: () => ({ economy: null, voiceBibles: new Set(), cast: new Set(), ledger: [], judge: null }),
  loadProposals: () => [{ pathId: 'claude-A', title: 'The Jam' }],
  loadLedger: () => [],
}));

import { GET } from '@/app/api/games/[gameId]/quests/route';
import { verdict, writeQuest } from './questFixture';

const ctx = (gameId: string) => ({ params: Promise.resolve({ gameId }) });
const get = async (gameId = 'gtai') => GET(new NextRequest(`http://localhost/api/games/${gameId}/quests`), ctx(gameId));

beforeEach(() => {
  fs.rmSync(path.join(ROOT, 'games'), { recursive: true, force: true });
  inject.verdict = null;
});
afterAll(() => { fs.rmSync(ROOT, { recursive: true, force: true }); });

describe('GET /api/games/[gameId]/quests', () => {
  it('returns the ledger with each quest\'s verdict and step acceptance, and writes nothing', async () => {
    writeQuest(ROOT, 'fax-jam', { selftest: 'succeeded', frame: true });
    writeQuest(ROOT, 'red-tape', { judge: false, runId: null }); // one council run on disk: fax-jam's is inferable
    inject.verdict = verdict('x', { economy: 'red' });
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.count).toBe(2);
    expect(body.data.blocked).toBe(2);
    const fax = body.data.quests.find((q: { questId: string }) => q.questId === 'fax-jam');
    expect(fax.entityId).toBe('gtai-fax-jam');
    expect(fax.verdict.blockedBy).toEqual(['economy']);
    expect(fax.steps.map((s: { label: string; acceptance: { status: string } }) => [s.label, s.acceptance.status])).toEqual([
      ['Council', 'pass'], ['Plan', 'pass'], ['Guards', 'fail'], ['Package', 'pass'], ['In-game', 'pass'],
    ]);
    expect(fs.existsSync(path.join(ROOT, 'pof.db'))).toBe(false);
  });

  it('is GTAI-only', async () => {
    expect((await get('pof')).status).toBe(404);
  });
});
