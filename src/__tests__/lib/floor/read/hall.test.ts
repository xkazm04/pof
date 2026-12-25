/**
 * The Hall read model (`@/lib/floor/read/hall`) over a private in-memory store per test: it parses `FloorHallSchema`
 * for a game with and without a decision source, keeps the honesty rules (no-source never 0, a proposal is not an
 * answer, demo agents only when allowed and always `demo: true`), and reads Studio rounds, voice casting (peaks only
 * from a registered asset), operations and lanes.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DIMENSIONS } from '@pof-std/contracts';
import { FloorHallSchema, type FloorHall } from '@/lib/floor/types';
import { buildHall } from '@/lib/floor/read/hall';
import { floorGame } from '@/lib/floor/read/game';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { importAssets, openProblem, setMeta, writeDecision } from '@/lib/game-status/writes';
import { ensureStudioTables } from '@/lib/decision-studio/studioDb';
import { castVoice, createVoiceDb } from '@/lib/voice/voice-db';
import { createCastingDb } from '@/lib/voice/castingDb';
import type { LanesBoard } from '@/lib/games/runners/runnerTypes';

const boards = vi.hoisted(() => ({ asked: [] as ({ git?: (cwd: string, args: string[]) => string } | undefined)[] }));
vi.mock('@/lib/games/runners/readRunners', async (orig) => ({
  ...(await orig<typeof import('@/lib/games/runners/readRunners')>()),
  readLanesBoard: (gameId: string, deps?: { git?: (cwd: string, args: string[]) => string }) => { boards.asked.push(deps); return { gameId, readAt: '', configured: false, reason: 'none', roots: [] }; },
}));

const NOW = new Date('2026-12-21T12:00:00.000Z');
const G = 'gtai';
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); ensureStatusTables(db); });
afterEach(() => { db.close(); });

function must<T>(r: { ok: true; data: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.data;
}
const noLanes = (id: string): LanesBoard => ({ gameId: id, readAt: NOW.toISOString(), configured: false, reason: 'none', roots: [] });

function hall(gameId: string, opts: Parameters<typeof buildHall>[1] = {}): FloorHall {
  const snapshot = buildSnapshot(gameId, NOW, { db });
  const game = must(floorGame(gameId, { db, now: NOW, root: null, snapshot }));
  const model = buildHall(game, { lanes: noLanes, demo: false, ...opts });
  const parsed = FloorHallSchema.safeParse(model);
  if (!parsed.success) throw new Error(parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return parsed.data;
}

describe('Hall read model', () => {
  it('a game with no status has no decision source, never a 0', () => {
    const h = hall('pof');
    expect(h.game.decisions?.state).toBe('no-source');
    expect(h.decisions).toEqual([]);
    expect(h.game.areas).toEqual([]);
    expect(h.agents.measured.state).toBe('measured');
    expect(h.agents.demo).toEqual([]);
  });

  it('lore that can not be read is said, with no number of holes', () => {
    expect(hall('pof').loreUnread).toBeUndefined();
    db.prepare("INSERT INTO gs_lore (game_id, body_json, by, updated_at) VALUES ('pof', '{\"old\":true}', 'agent', ?)").run(NOW.toISOString());
    const h = hall('pof');
    expect(h.loreUnread).toBe(true);
    expect(h.holes).toBeUndefined();
  });

  it('demo agents appear only when allowed, each labelled demo', () => {
    const h = hall('pof', { demo: true });
    expect(h.agents.demo.length).toBeGreaterThan(0);
    expect(h.agents.demo.every((a) => a.demo === true)).toBe(true);
    expect(hall('pof', { demo: false }).agents.demo).toEqual([]);
  });

  it('lists every decision with its draft apart from its answer, and conflict choices as options', () => {
    must(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }));
    must(writeDecision(G, { dimension: 'vision.pitch', action: 'propose', proposal: 'A robot hitman story' }, { db, now: NOW }));
    must(writeDecision(G, { dimension: 'vision.audience', action: 'confirm', value: 'Adults', by: 'you' }, { db, now: NOW }));
    must(openProblem(G, {
      id: 'p-conflict', kind: 'conflict', dimension: 'look.art', severity: 'attention', title: 'Two answers disagree',
      action: { who: 'you', what: 'Pick one', needsHuman: true, choices: [{ label: 'Keep riso', then: 'riso stays' }, { label: 'Go painterly', then: 'repaint' }] },
    }, { db, now: NOW }));
    const h = hall(G);
    expect(h.game.decisions).toBeUndefined();
    expect(h.decisions).toHaveLength(DEFAULT_DIMENSIONS.dimensions.length);
    const pitch = h.decisions.find((d) => d.dimension === 'vision.pitch');
    expect(pitch?.state).toBe('proposed');
    expect(pitch?.proposal).toBe('A robot hitman story');
    expect(pitch?.answer).toBeUndefined();
    expect(pitch?.settled).toBe(false);
    expect(pitch?.history.length).toBeGreaterThan(0);
    const audience = h.decisions.find((d) => d.dimension === 'vision.audience');
    expect(audience?.answer).toBe('Adults');
    expect(audience?.answeredBy).toBe('you');
    const art = h.decisions.find((d) => d.dimension === 'look.art');
    expect(art?.options.map((o) => o.summary)).toEqual(['Keep riso', 'Go painterly']);
    const ask = h.operations.find((o) => o.id === `${G}:problem:p-conflict`);
    expect(ask?.kind).toBe('ask');
    expect(ask?.needs).toBe('choose');
    expect(h.sources['db:gs_problems']).toBeDefined();
    // links to plan areas are omitted when the plan's areas are unknown, never guessed
    expect(pitch?.links.l0).toBeUndefined();
    expect(hall(G, { areaIds: new Set(['vision']) }).decisions.find((d) => d.dimension === 'vision.pitch')?.links.l0).toEqual(['vision']);
  });

  it('reads Studio rounds as explorations and the newest round as the decision options', () => {
    must(setMeta(G, { pitch: 'x' }, { db, now: NOW }));
    ensureStudioTables(db);
    db.prepare("INSERT INTO studio_explorations (id, game_id, dimension, question, state, picked_variant_id, created_at, updated_at) VALUES ('ex-00000001', ?, 'look.art', 'Which look?', 'exploring', NULL, ?, ?)").run(G, NOW.toISOString(), NOW.toISOString());
    db.prepare("INSERT INTO studio_rounds (id, exploration_id, n, direction, council_run_id, by, blind, created_at) VALUES ('r-00000001', 'ex-00000001', 1, 'try two', NULL, 'agent', 0, ?)").run(NOW.toISOString());
    const v = db.prepare("INSERT INTO studio_variants (id, round_id, position, label, kind, summary, body, files_json, source_json, verdict, note, recommended) VALUES (?, 'r-00000001', ?, ?, 'image', ?, NULL, ?, NULL, 'none', NULL, ?)");
    v.run('v-00000001', 0, 'A', 'Riso', JSON.stringify(['a.png']), 1);
    v.run('v-00000002', 1, 'B', 'Painterly', '[]', 0);
    const h = hall(G, { exploreDir: 'Z:/no/such/dir' });
    expect(h.explorations).toHaveLength(1);
    const ex = h.explorations[0];
    expect(ex.decisionId).toBe(`${G}:look.art`);
    expect(ex.studioStatus).toBe('waiting-on-you');
    expect(ex.rounds[0].variants.map((x) => x.label)).toEqual(['A', 'B']);
    expect(ex.rounds[0].variants[0].media).toBeUndefined(); // a file not on disk is never a broken picture
    const art = h.decisions.find((d) => d.dimension === 'look.art');
    expect(art?.explorationIds).toEqual(['ex-00000001']);
    expect(art?.options.map((o) => o.label)).toEqual(['A', 'B']);
    expect(art?.options[0].recommended).toBe(true);
  });

  it('reads voice casting; peaks only from a registered media asset', () => {
    createVoiceDb(db);
    createCastingDb(db);
    const t = Date.parse('2026-11-01T00:00:00Z');
    const voice = db.prepare("INSERT INTO voice_voices (id, gameId, characterId, name, providerVoiceId, source, designPrompt, previews, status, createdAt, updatedAt) VALUES (?, ?, 'kerf', ?, NULL, 'designed', 'gravel', ?, ?, ?, ?)");
    voice.run('vo-1', G, 'Kerf A', JSON.stringify([{ file: 'x.mp3', durationMs: 12_300 }]), 'cast', t, t);
    voice.run('vo-2', G, 'Kerf B', '[]', 'candidate', t, t);
    db.prepare("INSERT INTO voice_cast_rounds (id, gameId, characterId, roundNo, brief, sampleText, model, status, ownerNote, createdAt, closedAt) VALUES ('rd-1', ?, 'kerf', 1, 'brief', 'Hello.', 'm', 'cast', NULL, ?, ?)").run(G, t, t);
    const cand = db.prepare("INSERT INTO voice_cast_candidates (voiceId, roundId, label, seed, parentVoiceId, verdict, note, verdictAt) VALUES (?, 'rd-1', ?, NULL, NULL, ?, NULL, NULL)");
    cand.run('vo-1', 'A', 'cast');
    cand.run('vo-2', 'B', 'decline');
    must(importAssets(G, [{ id: 'media/voice/vo-1.ogg', name: 'Kerf A preview', media: { type: 'audio', basis: 'derived', from: 'voice preview', peaks: [0.1, 0.9, 0.4] } }], { db, now: NOW }));
    const h = hall(G);
    expect(h.voice).toHaveLength(1);
    const kerf = h.voice[0];
    expect(kerf.state).toBe('picked');
    const [a, b] = kerf.rounds[0].candidates;
    expect(a.audio?.seconds).toBe(12.3);
    expect(a.audio?.peaks).toEqual([0.1, 0.9, 0.4]);
    expect(b.audio?.peaks).toBeUndefined();
    expect(String(a.audio?.path)).toContain('/voice/audio?voiceId=vo-1');
  });

  it('a character\'s lines are the ones a quest still has, and a take counts for its own quest only', () => {
    createVoiceDb(db);
    createCastingDb(db);
    const line = db.prepare("INSERT INTO voice_lines (gameId, questId, lineId, speaker, text, textHash, questOrder, lineOrder, present, syncedAt) VALUES (?, ?, ?, ?, 'Hello.', 'h', 1, 1, ?, 0)");
    line.run(G, 'q-one', 'l1', 'kerf', 1);
    line.run(G, 'q-two', 'l1', 'dent', 1);
    line.run(G, 'q-one', 'l2', 'kerf', 0); // cut from the quest
    line.run(G, 'q-one', 'l3', 'ghost', 0); // every line of this character was cut
    db.prepare("INSERT INTO voice_takes (id, gameId, questId, lineId, voiceId, providerVoiceId, textHash, direction, sentText, settings, file, chars, createdAt) VALUES ('t1', ?, 'q-two', 'l1', 'v', 'p', 'h', '', '', '{}', 'f', 1, 0)").run(G);
    const seen = hall(G).voice.map((v) => [v.characterId, v.state, (v.lines as { lineId: string; takes: number }[]).map((l) => `${l.lineId}:${l.takes}`)]);
    expect(seen).toEqual([['dent', 'temp', ['l1:1']], ['kerf', 'open', ['l1:0']]]);
  });

  it('the cast voice is the one the voice store has cast, also outside a round and after a recast', () => {
    createVoiceDb(db);
    createCastingDb(db);
    const voice = db.prepare("INSERT INTO voice_voices (id, gameId, characterId, name, providerVoiceId, source, designPrompt, previews, status, createdAt, updatedAt) VALUES (?, ?, 'kerf', ?, NULL, 'designed', 'gravel', '[]', 'candidate', 0, 0)");
    voice.run('vo-1', G, 'Kerf A');
    voice.run('vo-2', G, 'Kerf B');
    db.prepare("INSERT INTO voice_cast_rounds (id, gameId, characterId, roundNo, brief, sampleText, model, status, ownerNote, createdAt, closedAt) VALUES ('rd-1', ?, 'kerf', 1, 'brief', 'Hello.', 'm', 'cast', NULL, 0, 0)").run(G);
    db.prepare("INSERT INTO voice_cast_candidates (voiceId, roundId, label, seed, parentVoiceId, verdict, note, verdictAt) VALUES ('vo-1', 'rd-1', 'A', NULL, NULL, 'cast', NULL, NULL)").run();
    castVoice(db, 'vo-1');
    expect(hall(G).voice[0]).toMatchObject({ state: 'picked', cast: { voiceId: 'vo-1', label: 'A' } });
    castVoice(db, 'vo-2'); // cast directly, no round
    const kerf = hall(G).voice[0];
    expect(kerf).toMatchObject({ state: 'picked', cast: { voiceId: 'vo-2', label: 'Kerf B' } });
    expect(kerf.rounds[0].candidates[0].verdict).toBe('replaced');
  });

  it('counts lanes without asking git about their commits', () => {
    boards.asked.length = 0;
    hall(G, { lanes: undefined });
    expect(boards.asked).toHaveLength(1);
    // The reader's own default runs git (a process per lane and question); the count needs only the lane states.
    expect(boards.asked[0]?.git?.('.', ['log'])).toBe('');
  });

  it('counts working agents from running work and lanes', () => {
    const board: LanesBoard = {
      gameId: G, readAt: NOW.toISOString(), configured: true,
      roots: [{ root: 'r', name: 'n', lanes: [{ state: 'running' }, { state: 'done' }, { state: 'building' }] } as unknown as LanesBoard['roots'][number]],
    };
    const h = hall(G, { lanes: () => board });
    expect(h.agents.measured.value).toBe(2);
    expect(h.sources['api:lanes']).toBeDefined();
  });
});
