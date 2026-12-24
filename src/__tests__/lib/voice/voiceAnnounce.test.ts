/** A committed voice write tells the open page once; a sync that says nothing new tells nobody. */
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const started = Date.now(); // process ids are reused: a pid alone can open an older run's files
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_VOICE_DIR = `${dir}/pof-vitest/voice-announce-${process.pid}-${started}/voice`;
});
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createVoiceDb, castVoice, setVerdict, listTakes } from '@/lib/voice/voice-db';
import { createCastingDb, insertCandidate, insertRound, submitRound } from '@/lib/voice/castingDb';
import { syncQueue } from '@/lib/voice/lineQueue';
import { addStockCandidate } from '@/lib/voice/design';
import { generateTakes, type TakeDeps } from '@/lib/voice/takes';
import { lastStatusSeq } from '@/lib/game-status/events';
import { makeFixtureRoot, writeQuest } from './voiceFixture';

let db: Database.Database;
let root: string;
const game = `va-${process.pid}`;
const deps: TakeDeps = {
  synth: async () => ({ bytes: Buffer.from('mp3'), format: 'mp3', sentText: 'x', chars: 1 }),
  createVoice: async () => 'created', measure: async () => ({ durationMs: 1, loudnessLufs: -18, maxSilenceMs: 0 }), now: () => 1000,
};
const told = (): (() => number) => { const before = lastStatusSeq(game); return () => lastStatusSeq(game) - before; };

beforeEach(() => { db = new Database(':memory:'); createVoiceDb(db); createCastingDb(db); root = makeFixtureRoot(); });
afterAll(() => fs.rmSync(String(process.env.POF_VOICE_DIR), { recursive: true, force: true }));

it('announces the lines once, not a sync that only re-stamps them, and a changed text once', () => {
  let n = told(); syncQueue(db, game, root); expect(n()).toBe(1);
  // Another process's first sync: the same packages under another path rewrite every line and say nothing new.
  const same = `${root}${path.sep}.`;
  n = told(); syncQueue(db, game, same); expect(n()).toBe(0);
  writeQuest(root, 'alpha', 'act2', '2026-11-05T00:00:00Z', [{ id: 'a1', speaker: 'rivet', text: 'Rewritten.' }]);
  n = told(); syncQueue(db, game, root); expect(n()).toBe(1);
});

it('announces each owner and agent write once, a round submit too', async () => {
  syncQueue(db, game, root);
  let n = told();
  const voice = addStockCandidate(db, game, 'rivet', 'stock-1', 'Liam', null);
  expect(n()).toBe(1);
  n = told(); addStockCandidate(db, game, 'rivet', 'stock-1', 'Liam', null); expect(n()).toBe(0);
  n = told(); castVoice(db, voice.id); expect(n()).toBe(1);
  n = told(); await generateTakes(db, { gameId: game, questId: 'alpha', lineId: 'a1', n: 2, direction: '' }, deps); expect(n()).toBe(1);
  n = told(); setVerdict(db, listTakes(db, game)[0].id, 'rejected', null); expect(n()).toBe(1);
  insertRound(db, { id: 'r1', gameId: game, characterId: 'rivet', roundNo: 1, brief: '', sampleText: '', model: 'm', status: 'open', ownerNote: null, createdAt: 1, closedAt: null });
  insertCandidate(db, { voiceId: voice.id, roundId: 'r1', label: 'A', seed: 1, parentVoiceId: null, verdict: 'pending', note: null, verdictAt: null });
  n = told(); expect(submitRound(db, 'r1', [{ voiceId: voice.id, verdict: 'cast', note: null }], null).ok).toBe(true); expect(n()).toBe(1);
});
