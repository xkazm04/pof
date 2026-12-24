/** The approvals of a 500-line game are read once per read: the number of statements does not grow with the lines. */
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { questVoices } from '@/lib/floor/read/l2/questVoice';
import { floorGame } from '@/lib/floor/read/game';
import { castVoice, createVoiceDb, insertTake, insertVoice, upsertLine } from '@/lib/voice/voice-db';
import type { TakeRow } from '@/lib/voice/types';
import { setMeta } from '@/lib/game-status/writes';

afterEach(() => vi.unstubAllEnvs());

describe('a 500-line game', () => {
  it('asks the database the same number of times for 1 line as for 500', () => {
    vi.stubEnv('POF_GAMES_ROOT', 'no-such-folder');
    const db = new Database(':memory:');
    createVoiceDb(db);
    setMeta('gtai', { pitch: 'Robots', engine: 'godot' }, { db, now: new Date(0) });
    insertVoice(db, { id: 'v1', gameId: 'gtai', characterId: 'rivet', name: 'v', providerVoiceId: 'p', source: 'stock', designPrompt: null, previews: [], status: 'candidate', createdAt: 0, updatedAt: 0, takeProfile: null });
    castVoice(db, 'v1');
    db.transaction(() => {
      for (let i = 0; i < 500; i++) {
        upsertLine(db, { gameId: 'gtai', questId: 'q', lineId: `l${i}`, speaker: 'rivet', text: 't', textHash: 'h', purpose: [], lineClass: 'story', when: [], beatId: null, beatTitle: null, beatSummary: null, questOrder: 0, lineOrder: i, present: true, syncedAt: 0 });
        insertTake(db, { id: `t${i}`, gameId: 'gtai', questId: 'q', lineId: `l${i}`, voiceId: 'v1', providerVoiceId: 'p', textHash: 'h', direction: '', sentText: 't', settings: { model: 'm' } as TakeRow['settings'], file: 'f', durationMs: null, loudnessLufs: null, maxSilenceMs: null, readbackText: null, readbackWer: null, readbackStatus: 'off', readbackReason: null, chars: 1, verdict: 'approved', verdictNote: null, verdictAt: null, createdAt: i });
      }
    })();
    const prepare = vi.spyOn(db, 'prepare');
    const read = (lines: number) => {
      const g = floorGame('gtai', { db, now: new Date(0), root: null });
      if (!g.ok) throw new Error(g.error.error);
      prepare.mockClear();
      const started = performance.now();
      const voices = questVoices(g.data);
      for (let i = 0; i < lines; i++) expect(voices.line('q', `l${i}`).state).toBe('approved');
      return { statements: prepare.mock.calls.length, ms: performance.now() - started };
    };
    const one = read(1), all = read(500);
    process.stdout.write(`[final-voice] 500 lines: ${all.statements} statements, ${all.ms.toFixed(0)} ms (1 line: ${one.statements}, ${one.ms.toFixed(0)} ms)\n`);
    expect(all.statements).toBe(one.statements);
    db.close();
  });
});
