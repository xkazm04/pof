/** "Final voice" is said only of an approved take that still counts (the Voice page's rule) and that the game's record names. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { countVoices, questVoices, voiceProgress } from '@/lib/floor/read/l2/questVoice';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { voiceTakes, takeKey } from '@/lib/floor/read/sources';
import { hashText, queueEntries, syncQueue } from '@/lib/voice/lineQueue';
import { castVoice, createVoiceDb, insertTake, insertVoice, setTakeProfile, setVerdict } from '@/lib/voice/voice-db';
import type { TakeRow, VoiceRow } from '@/lib/voice/types';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setMeta } from '@/lib/game-status/writes';

const G = 'gtai';
const Q = 'dock-run';
const T0 = new Date('2026-12-21T10:00:00.000Z');
const TEXT: Record<string, string> = { hello: 'On the run.', bye: 'Gone.' };
const MODEL = { model: 'm', speed: 1, stability: 0.5, style: 0, similarityBoost: 0.5 };
let base: string;
let db: Database.Database;

const json = (rel: string, v: unknown) => { mkdirSync(path.dirname(path.join(base, rel)), { recursive: true }); writeFileSync(path.join(base, rel), typeof v === 'string' ? v : JSON.stringify(v)); };
/** The quest package the floor and the Voice page read. */
const questFile = (text: Record<string, string> = TEXT) => json(`games/gtai/quests/${Q}/quest.json`, {
  schema: 'gtai.quest/1', id: Q, act: 'act1', status: 'fused', title: 'Dock run', logline: 'l', goal: 'g', whyNotFiller: 'w',
  reward: { cash: 1, unlocks: [] }, difficulty: { heatPeak: 1, enemyCount: 1, enemyWaves: 1, minutes: 1, timeLimitS: null, failStates: [] },
  story: { reads: [], writes: [] }, provenance: { sources: [], ownerNotes: '', fusedAt: '2026-01-01' }, overrides: [],
  fingerprint: { giver: 'a', coreVerb: 'b', location: 'c', payoffKind: 'd' },
  characters: [{ id: 'rivet', name: 'Rivet', status: 'new', role: 'hero' }],
  beats: [{ id: 'b1', title: 'Wake', summary: 's', objective: { verb: 'go' }, lineIds: Object.keys(text) }],
  lines: Object.entries(text).map(([id, t]) => ({ id, speaker: 'rivet', text: t, purpose: [] })), mechanics: [],
});
/** The game's own copy, as the voice export leaves it. */
const gameQuest = (takes: Record<string, string>, text: Record<string, string> = TEXT) => json(`game/project/quests/${Q}/quest.json`, {
  lines: Object.entries(text).map(([id, t]) => ({ id, text: t, ...(takes[id] ? { audioTake: { takeId: takes[id], voiceId: 'p', model: 'm' } } : {}) })),
});
const voice = (id: string): VoiceRow => ({ id, gameId: G, characterId: 'rivet', name: id, providerVoiceId: 'p', source: 'stock', designPrompt: null, previews: [], status: 'candidate', createdAt: 0, updatedAt: 0, takeProfile: null });
function record(id: string, lineId: string, voiceId = 'v1') {
  const t: TakeRow = {
    id, gameId: G, questId: Q, lineId, voiceId, providerVoiceId: 'p', textHash: hashText(TEXT[lineId]), direction: '', sentText: TEXT[lineId], settings: MODEL, file: 'f',
    durationMs: null, loudnessLufs: null, maxSilenceMs: null, readbackText: null, readbackWer: null, readbackStatus: 'off', readbackReason: null, chars: 1, verdict: 'pending', verdictNote: null, verdictAt: null, createdAt: 0,
  };
  insertTake(db, t);
}
function approve(id: string, lineId: string, voiceId = 'v1') {
  record(id, lineId, voiceId);
  setVerdict(db, id, 'approved', null, 1);
}

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'floor-final-'));
  vi.stubEnv('POF_GAMES_ROOT', base);
  vi.stubEnv('POF_GAME_ROOT_GTAI', path.join(base, 'game'));
  db = new Database(':memory:');
  createVoiceDb(db);
  setMeta(G, { pitch: 'Robots', engine: 'godot' }, { db, now: T0 });
  const r = setProduction(G, { acts: [], characters: [], inventory: [] }, { db, now: T0 });
  if (!r.ok) throw new Error(r.error);
  mkdirSync(path.join(base, 'game'));
  questFile();
  insertVoice(db, voice('v1'));
  insertVoice(db, voice('v2'));
  castVoice(db, 'v1');
  syncQueue(db, G, base);
});
afterEach(() => { db.close(); vi.unstubAllEnvs(); rmSync(base, { recursive: true, force: true }); });

/** A new read each time: `floorGame` is one request. */
function game(): FloorGame {
  const g = floorGame(G, { db, now: T0, root: path.join(base, 'game') });
  if (!g.ok) throw new Error(g.error.error);
  return { ...g.data, def: { ...g.data.def, engine: { kind: 'web', root: null } } };
}
const line = (id = 'hello') => questVoices(game()).line(Q, id);

describe('an approved take', () => {
  beforeEach(() => approve('t1', 'hello'));

  it('is final only when the game\'s record names it', () => {
    gameQuest({ hello: 't1' });
    expect(line()).toMatchObject({ state: 'final', note: 'Final voice, in the game' });
    expect(line().fix).toBeUndefined();
  });
  it('is approved, not in the game yet, until exported', () => {
    gameQuest({});
    expect(line()).toMatchObject({ state: 'approved', note: 'Approved, not in the game yet', fix: true });
  });
  it('says the game plays another take', () => {
    gameQuest({ hello: 'old' });
    expect(line()).toMatchObject({ state: 'approved', note: 'Approved, not in the game yet. The game plays another take' });
  });
  it('is outdated when the text changed, before the Voice page has seen it', () => {
    gameQuest({});
    questFile({ ...TEXT, hello: 'On the move.' });
    expect(line()).toMatchObject({ state: 'outdated', note: expect.stringContaining('Needs a new recording: the text changed'), fix: true });
  });
  it('is outdated when exported and then edited, and says the game still plays it', () => {
    gameQuest({ hello: 't1' });
    questFile({ ...TEXT, hello: 'On the move.' });
    expect(line().state).toBe('outdated');
    expect(line().note).toContain('The game still plays the old take');
  });
  it('is outdated when the part is re-cast', () => {
    gameQuest({ hello: 't1' });
    castVoice(db, 'v2');
    expect(line()).toMatchObject({ state: 'outdated', note: 'Needs a new recording: another voice was cast. The game still plays the old take' });
  });
  it('says that a new recording already waits, not that one is needed', () => {
    gameQuest({ hello: 't1' });
    castVoice(db, 'v2');
    record('t2', 'hello', 'v2');
    expect(line()).toMatchObject({ state: 'outdated', note: 'A new recording waits for your approval. The game still plays the old take', fix: true });
  });
  it('is outdated when the voice\'s settings changed', () => {
    gameQuest({});
    setTakeProfile(db, 'v1', { ...MODEL, speed: 1.1 });
    expect(line()).toMatchObject({ state: 'outdated', note: 'Needs a new recording: the voice\u2019s settings changed' });
  });
  it('does not invent "not in the game" where the game has no record, or one that can not be read', () => {
    expect(line()).toMatchObject({ state: 'approved', unplaced: true, note: 'Approved. Whether it is in the game is not known: the game has no record of this quest' });
    expect(line().fix).toBeUndefined();
    json(`game/project/quests/${Q}/quest.json`, '{ not json');
    expect(line().note).toContain('can not be read');
    expect(voiceProgress(countVoices([line()])).text).toBe('1 line: 1 approved, not known whether in the game, 0 final.');
  });
  it('says when the game\'s copy of the line reads differently', () => {
    gameQuest({ hello: 't1' }, { ...TEXT, hello: 'Other words.' });
    expect(line().note).toBe('Final voice, in the game. The game\u2019s copy of this line has different words');
  });
  it('writes nothing', () => {
    const before = db.prepare('SELECT total_changes() AS n').get();
    line();
    expect(db.prepare('SELECT total_changes() AS n').get()).toEqual(before);
  });
  it('is final as before in a voice store from before the columns the rule reads', () => {
    db.exec('DROP TABLE voice_takes; CREATE TABLE voice_takes (gameId TEXT, questId TEXT, lineId TEXT, verdict TEXT)');
    db.prepare("INSERT INTO voice_takes VALUES (?, ?, 'hello', 'approved')").run(G, Q);
    expect(line().state).toBe('final');
    db.exec('DROP TABLE voice_voices; DROP TABLE voice_lines');
    expect(line().state).toBe('final');
  });
  it('counts for the hall as it did: takes and approvals', () => {
    expect(voiceTakes(game()).get(takeKey(Q, 'hello'))).toEqual({ n: 1, ok: 1 });
  });
});

describe('the same rows read by the Voice page and by the floor', () => {
  it('agree on which lines an approval counts for', () => {
    approve('t1', 'hello');
    approve('t2', 'bye', 'v2');
    gameQuest({ hello: 't1' });
    const proven = queueEntries(db, G, syncQueue(db, G, base)).filter((e) => e.state === 'proven').map((e) => e.lineId);
    const v = questVoices(game());
    expect(Object.keys(TEXT).filter((id) => ['final', 'approved'].includes(v.line(Q, id).state))).toEqual(proven);
    expect([v.line(Q, 'hello').state, v.line(Q, 'bye').state]).toEqual(['final', 'outdated']);
  });
  it('every surface says it: the quest page, the rooms and the lines', () => {
    approve('t1', 'hello');
    approve('t2', 'bye');
    gameQuest({ hello: 't1' });
    const g = game();
    const page = buildL2Page(g, 'quest', Q)?.item as unknown as { voice: object; beats: { scene: { lines: { voice: string; voiceNote?: string }[] } }[]; production: { key: string; state: string; detail?: string }[] };
    expect(page.voice).toMatchObject({ lines: 2, final: 1, approved: 1, outdated: 0 });
    expect(page.beats[0].scene.lines.map((l) => l.voice)).toEqual(['final', 'approved']);
    const step = page.production.find((s) => s.key === 'voices');
    expect(step).toMatchObject({ state: 'partial', detail: '2 lines: 1 approved and not in the game yet, 1 final.' });
    const rows = buildL1(g, 'dialogue')?.rows ?? [];
    expect(rows.map((r) => r.coverage.voiced)).toEqual(['done', 'partial']);
    expect(rows[1].detail?.voiced).toBe('Approved, not in the game yet.');
    expect(buildL1(g, 'quests')?.rows.find((r) => r.id === `quest:${Q}`)?.coverage.voice).toBe('partial');
  });
});
