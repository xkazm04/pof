/** The recordings the Hall says wait: the Voice page's own number, over the quest files as they are now. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildHall } from '@/lib/floor/read/hall';
import { buildTakes } from '@/lib/floor/read/hall/takes';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { hashText, queueEntries, syncQueue } from '@/lib/voice/lineQueue';
import { castVoice, createVoiceDb, insertTake, insertVoice, setVerdict } from '@/lib/voice/voice-db';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai';
const Q = 'dock-run';
const TEXT: Record<string, string> = { hello: 'On the run.', bye: 'Gone.' };
let base: string;
let db: Database.Database;

const file = () => path.join(base, `games/gtai/quests/${Q}/quest.json`);
const questFile = (text: Record<string, string>) => writeFileSync(file(), JSON.stringify({
  schema: 'gtai.quest/1', id: Q, act: 'act1', status: 'fused', title: 'Dock run', logline: 'l', goal: 'g', whyNotFiller: 'w',
  reward: { cash: 1, unlocks: [] }, difficulty: { heatPeak: 1, enemyCount: 1, enemyWaves: 1, minutes: 1, timeLimitS: null, failStates: [] },
  story: { reads: [], writes: [] }, provenance: { sources: [], ownerNotes: '', fusedAt: '2026-01-01' }, overrides: [],
  fingerprint: { giver: 'a', coreVerb: 'b', location: 'c', payoffKind: 'd' }, characters: [{ id: 'rivet', name: 'Rivet', status: 'new', role: 'hero' }],
  beats: [{ id: 'b1', title: 'Wake', summary: 's', objective: { verb: 'go' }, lineIds: Object.keys(text) }],
  lines: Object.entries(text).map(([id, t]) => ({ id, speaker: 'rivet', text: t, purpose: [] })), mechanics: [],
}));
const voice = (id: string) => insertVoice(db, { id, gameId: G, characterId: 'rivet', name: id, providerVoiceId: 'p', source: 'stock', designPrompt: null, previews: [], status: 'candidate', createdAt: 0, updatedAt: 0, takeProfile: null });
const record = (id: string, lineId: string, voiceId = 'v1') => insertTake(db, {
  id, gameId: G, questId: Q, lineId, voiceId, providerVoiceId: 'p', textHash: hashText(TEXT[lineId]), direction: '', sentText: TEXT[lineId],
  settings: { model: 'm', speed: 1, stability: 0.5, style: 0, similarityBoost: 0.5 }, file: 'f', durationMs: null, loudnessLufs: null, maxSilenceMs: null,
  readbackText: null, readbackWer: null, readbackStatus: 'off', readbackReason: null, chars: 1, verdict: 'pending', verdictNote: null, verdictAt: null, createdAt: 0,
});

beforeEach(() => {
  base = makeTempDir('floor-takes-');
  vi.stubEnv('POF_GAMES_ROOT', base);
  vi.stubEnv('POF_GAME_ROOT_GTAI', path.join(base, 'game'));
  mkdirSync(path.join(base, 'game'));
  mkdirSync(path.dirname(file()), { recursive: true });
  db = new Database(':memory:');
  createVoiceDb(db);
  questFile(TEXT);
  voice('v1');
  voice('v2');
  castVoice(db, 'v1');
  syncQueue(db, G, base);
});
afterEach(() => { db.close(); vi.unstubAllEnvs(); rmSync(base, { recursive: true, force: true }); });

/** A new read each time: `floorGame` is one request. */
function game(id = G, of = db): FloorGame {
  const g = floorGame(id, { db: of, root: path.join(base, 'game') });
  if (!g.ok) throw new Error(g.error.error);
  return { ...g.data, def: { ...g.data.def, engine: { kind: 'web', root: null } } };
}
const pageSays = () => queueEntries(db, G, syncQueue(db, G, base)).filter((e) => e.state === 'awaiting-verdict').length;

describe('recordings that wait for a verdict', () => {
  it('counts lines, not takes, and is the number of the Voice page', () => {
    record('t1', 'hello');
    record('t2', 'hello');
    record('t3', 'bye');
    expect(buildTakes(game())).toEqual({ lines: 2 });
    expect(pageSays()).toBe(2);
    expect(buildHall(game()).takes).toEqual({ lines: 2 });
  });

  it('a verdict takes the line out; with nothing left there is no number', () => {
    record('t1', 'hello');
    record('t2', 'bye');
    setVerdict(db, 't1', 'approved', null, 1);
    expect(buildTakes(game())).toEqual({ lines: 1 });
    setVerdict(db, 't2', 'rejected', 'flat', 1);
    expect(buildTakes(game())).toBeUndefined();
    expect('takes' in buildHall(game())).toBe(false);
  });

  it('follows the quest file, before the Voice page has read it', () => {
    record('t1', 'hello');
    record('t2', 'bye');
    questFile({ hello: 'On the move.', bye: 'Gone.' });
    expect(buildTakes(game())).toEqual({ lines: 1 });
    questFile({ hello: 'On the move.' });
    expect(buildTakes(game())).toBeUndefined();
    expect(pageSays()).toBe(0);
  });

  it('a quest file that does not load keeps its lines, as on the page', () => {
    record('t1', 'hello');
    writeFileSync(file(), '{ "id": "dock-run", ');
    expect(buildTakes(game())).toEqual({ lines: 1 });
    expect(pageSays()).toBe(1);
  });

  it('a try-out and a take in a voice that was replaced do not wait', () => {
    record('t1', 'hello', 'v2');
    expect(buildTakes(game())).toBeUndefined();
    expect(pageSays()).toBe(0);
  });

  it('a store without voice has no number', () => {
    const bare = new Database(':memory:');
    expect(buildTakes(game(G, bare))).toBeUndefined();
    bare.close();
  });
});
