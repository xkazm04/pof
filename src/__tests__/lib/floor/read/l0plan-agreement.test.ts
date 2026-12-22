/**
 * Lane L0: the plan and the rooms say the same.
 *  - every recorded problem shows once: on the room that lists its decision, on the area it names, or on the Hall;
 *  - for every room where the tile and the room page both state a number (entries, entries started, entries done,
 *    decisions, decisions settled) the numbers are equal;
 *  - a step the tile counts as done is done in at least one row of its room, also when a stored pass says that it never ran;
 *  - the quest tile says how final its voices are in the words of the quest's row;
 *  - a lore facet nobody has read for is not known, never "not written".
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { placeBlockers } from '@/components/floor/plan/blockers';
import { startedWords, stepLook, summarize, type RoomSummary } from '@/components/floor/plan/summary';
import { decisionsOf } from '@/components/floor/rooms/report/decisionModel';
import { FIXTURE_GAME_IDS, floorFixture } from '@/lib/floor/fixtures';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { ROOM_DIMENSIONS, roomOfDimension } from '@/lib/floor/read/l0/roomDimensions';
import { buildL1 } from '@/lib/floor/read/l1';
import { DECISION_ROOMS } from '@/lib/floor/read/l1/snapshot';
import type { FloorL0, FloorL1 } from '@/lib/floor/types';
import { setLore } from '@/lib/game-status/floorWrites';
import { setProduction } from '@/lib/game-status/productionWrites';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { openProblem, setMeta, writeDecision } from '@/lib/game-status/writes';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';
import { upsertArtifact } from '@/lib/pipeline-artifacts-db';
import { seededEntities } from '@/lib/catalog/seed';
import { upsertVerdict } from '@/lib/status/judge-verdicts-db';
import { stepsFor } from '@/lib/status/statusReads';

const G = 'lanternfall';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); });
afterEach(() => { db.close(); });
const o = () => ({ db, now: T0 });
const must = (r: { ok: boolean; error?: string }) => { if (!r.ok) throw new Error(r.error); };

const PROBLEMS = [
  { id: 'p-save', dimension: 'systems.save', room: 'saving' }, { id: 'p-tech', dimension: 'tech.tests', room: 'tech' },
  { id: 'p-price', dimension: 'ship.price', room: 'vision' }, { id: 'p-genre', dimension: 'play.genre', room: null, ask: true },
  { id: 'p-font', dimension: 'look.ui', room: null }, { id: 'p-camera', dimension: 'play.camera', room: 'controls', ask: true },
];

function lantern(): FloorGame {
  must(setMeta(G, { pitch: 'A lantern-lit mystery', engine: 'web', genre: 'mystery' }, o()));
  must(setProduction(G, {
    acts: [], characters: [{ id: 'ines', name: 'Ines', role: 'Player hero', acts: [], facets: {} }],
    inventory: [{ id: 'weapons', room: 'art', kind: 'weapons', label: 'Weapons', items: [{ name: 'Lantern', state: 'done' }, { name: 'Pike', state: 'partial' }, { name: 'Net', state: 'todo' }] }],
    metrics: [{ id: 'fps', label: 'Frame rate', kind: 'perf', value: 58, unit: 'fps', target: 60, better: 'higher', at: '2026-12-20T10:00:00.000Z' }],
  }, o()));
  for (const dimension of ['systems.economy', 'play.input', 'vision.pitch', 'ship.price']) must(writeDecision(G, { dimension, action: 'propose', proposal: 'A written draft.' }, o()));
  for (const p of PROBLEMS) {
    must(openProblem(G, { id: p.id, kind: p.ask ? 'conflict' : 'stale-doc', dimension: p.dimension, severity: 'attention', title: `Problem ${p.id}`,
      ...(p.ask ? { action: { who: 'you', what: `Choose for ${p.id}`, needsHuman: true, choices: [{ label: 'One', then: 'one' }, { label: 'Two', then: 'two' }] } } : {}) }, o()));
  }
  return { id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE }, root: null, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G] };
}
const sumsOf = (l0: FloorL0) => l0.areas.map((a) => summarize(a, l0.images));

describe('every recorded problem has one place', () => {
  const total = (l0: FloorL0) => {
    const p = placeBlockers(l0, sumsOf(l0));
    const rooms = [...p.flags.values()].reduce((n, f) => n + f.asks + f.held, 0);
    return { p, shown: rooms + p.hall.asks.length + p.hall.held.length };
  };

  it.each(FIXTURE_GAME_IDS)('%s: rooms and the Hall together show every problem', (g) => {
    const { l0 } = floorFixture(g);
    const { p, shown } = total(l0);
    expect(shown).toBe(l0.blockers?.length ?? 0);
    expect(p.asks.length).toBe((l0.blockers ?? []).filter((b) => b.action?.needsHuman).length);
  });

  it('goes to the room that lists the decision, then the area, else the Hall', () => {
    const l0 = buildL0(lantern());
    const { p, shown } = total(l0);
    expect(shown).toBe(PROBLEMS.length);
    for (const x of PROBLEMS.filter((q) => q.room)) expect(p.flags.get(x.room ?? ''), x.id).toMatchObject(x.ask ? { needs: true, asks: 1 } : { held: 1 });
    expect([...p.hall.asks, ...p.hall.held].map((x) => x.id).sort()).toEqual([`${G}:problem:p-font`, `${G}:problem:p-genre`]);
    // The name the owner reads is what they are asked to do, the same words as the Hall's entry.
    expect(p.hall.asks[0].name).toBe('Choose for p-genre');
  });
});

/** Every number both layers state for a room; an empty list = the two have nothing in common to disagree about. */
function compare(s: RoomSummary, c: FloorL1): [string, number, number][] {
  const out: [string, number, number][] = [], d = s.area.decisions;
  if (d) {
    const list = decisionsOf(c);
    out.push(['decisions', d.dimensions, list.length]);
    out.push(['settled', ['confirmed', 'locked', 'evidenced', 'na'].reduce((n, k) => n + (d.counts[k] ?? 0), 0), list.filter((x) => x.settled).length]);
  }
  const listed = s.area.items || s.started || s.area.roster || s.id === 'enemies';
  if (listed && s.value !== undefined && c.rows.length) out.push(['entries', s.value, c.rows.length]);
  if (s.started) {
    const steps = c.facets.filter((f) => f.group === 'step').map((f) => f.key);
    out.push(['started', s.started.n, c.rows.filter((r) => steps.some((k) => r.coverage[k] === 'done' || r.coverage[k] === 'partial')).length]);
  }
  if (s.area.items && s.progress) for (const [k, n] of [['done', s.progress.done], ['partial', s.progress.partial]] as const) out.push([k, n, c.rows.filter((r) => r.state === k).length]);
  return out;
}

describe('a tile and its room state the same numbers', () => {
  it('the two layers hold the same decisions per room', () => {
    expect(ROOM_DIMENSIONS).toEqual(DECISION_ROOMS);
    expect(roomOfDimension('play.camera', () => true)).toBe('controls');
    expect(roomOfDimension('play.camera', (r) => r !== 'controls')).toBeNull();
  });

  it('a game with a status', () => {
    const g = lantern(), seen = new Set<string>();
    for (const s of sumsOf(buildL0(g))) {
      const c = buildL1(g, s.id);
      if (!c) continue;
      for (const [what, tile, room] of compare(s, c)) { expect(tile, `${s.id} ${what}`).toBe(room); seen.add(what); }
    }
    expect([...seen].sort()).toEqual(['decisions', 'done', 'entries', 'partial', 'settled']);
  });

  it('a game with pipelines: entries started are the rows with any step written', () => {
    const [step] = stepsFor('items'), [e] = seededEntities('items');
    upsertArtifact({ catalogId: 'items', entityId: e.id, step: step.label, data: {}, ueAssets: [], status: 'pending', reason: 'lane L0 test', updatedAt: T0.toISOString() });
    const r = floorGame('pof', { now: T0, root: null, snapshot: null });
    if (!r.ok) throw new Error(r.error.error);
    const sums = sumsOf(buildL0(r.data)).filter((s) => ['items', 'combat-map', 'zone-map'].includes(s.id));
    expect(sums).toHaveLength(3);
    for (const s of sums) {
      const c = buildL1(r.data, s.id);
      if (!c) throw new Error(s.id);
      for (const [what, tile, room] of compare(s, c)) expect(tile, `${s.id} ${what}`).toBe(room);
    }
    const items = sums.find((s) => s.id === 'items');
    expect(items?.started?.n).toBeGreaterThan(0);
    expect(items && startedWords(items)[0]).toMatch(/^\d+ of \d+ started$/);
  });
});

describe('a stored pass that the room shows as Partial', () => {
  /** The test files share one database: a catalog that no other file writes to. */
  const QUIET = 'tutorial-beats';
  const pof = () => {
    const r = floorGame('pof', { now: T0, root: null, snapshot: null });
    if (!r.ok) throw new Error(r.error.error);
    const s = sumsOf(buildL0(r.data)).find((x) => x.id === QUIET), c = buildL1(r.data, QUIET);
    if (!s?.steps || !c) throw new Error(QUIET);
    const proven = s.steps.filter((x) => stepLook(x) === 'proven').map((x) => x.step);
    // One rule for every step of the tile: done there means done in a row of the room.
    for (const step of proven) expect(c.rows.some((row) => row.coverage[`step:${step}`] === 'done'), step).toBe(true);
    return { proven, done: s.progress?.done, look: (step: string) => { const x = s.steps?.find((q) => q.step === step); return x && stepLook(x); }, rows: c.rows, started: s.started?.n };
  };

  it('is done on neither the tile nor the row, and still counts as started', () => {
    const [e] = seededEntities(QUIET), steps = stepsFor(QUIET);
    const put = (step: string, data: Record<string, unknown>) => upsertArtifact({ catalogId: QUIET, entityId: e.id, step, data, ueAssets: [], status: 'pass', tier: 'L3', reason: 'lane L0 test', updatedAt: T0.toISOString() });
    for (const s of steps) put(s.label, { note: 'finished' });
    const before = pof();
    // A gate that passed does not outrank a review that failed: the row says Partial, so the tile does not say done.
    const [reviewed] = before.proven;
    upsertVerdict({ catalogId: QUIET, entityId: e.id, step: reviewed, judge: 'llm-panel', verdict: 'fail', score: 40, findings: 'Too thin.', model: 'test', judgedAt: T0.toISOString() });
    expect(pof().look(reviewed)).toBe('blocked');
    expect(before.proven.length).toBeGreaterThan(0);
    for (const s of steps) put(s.label, { note: 'finished', status: 'not run' });
    const after = pof();
    expect(after.proven).toEqual([]);
    expect(after.done).toBe(0);
    for (const step of before.proven.slice(1)) expect(after.look(step), step).toBe('waiting');
    expect(after.rows.find((x) => x.id === e.id)?.coverage[`step:${before.proven[0]}`]).toBe('partial');
    expect(after.started).toBe(before.started);
  });
});

describe('the voices of a quest', () => {
  let root = '';
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  /** The repository's own quest, with one line's sound file that the game's record calls temporary, or an approved take. */
  const quests = (take?: string) => {
    root = mkdtempSync(path.join(tmpdir(), 'floor-l0-voice-'));
    mkdirSync(path.join(root, 'voice'));
    writeFileSync(path.join(root, 'voice/rivet-my-hands.ogg'), 'x');
    execFileSync('git', ['-C', root, 'init', '-q']);
    execFileSync('git', ['-C', root, 'add', '.'], { stdio: 'ignore' });
    must(setMeta('gtai', { pitch: 'Robots', engine: 'web' }, o()));
    must(setProduction('gtai', { acts: [], characters: [], inventory: [{ id: 'voice-lines', room: 'sound', kind: 'voice', label: 'Voice lines', items: [{ name: 'Quest 1 collect-call (23 lines)', state: 'partial', note: 'all 23 voiced TEMP (stock voices)' }] }] }, o()));
    db.exec('CREATE TABLE voice_takes (gameId TEXT, questId TEXT, lineId TEXT, verdict TEXT)');
    if (take) db.prepare('INSERT INTO voice_takes VALUES (?, ?, ?, ?)').run('gtai', 'collect-call', 'rivet-my-hands', take);
    const g: FloorGame = { id: 'gtai', def: { id: 'gtai', title: 'GTAI', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE }, root, snapshot: buildSnapshot('gtai', T0, { db }), db, now: T0, dataIds: ['gtai'] };
    const s = sumsOf(buildL0(g)).find((x) => x.id === 'quests'), rows = buildL1(g, 'quests')?.rows.filter((x) => x.kind === 'quest') ?? [];
    return { sub: s?.sub, voices: s?.area.metrics.find((x) => x.label === 'dialogue lines')?.breakdown, rows };
  };

  it.each([['temporary', undefined, { final: 0, recorded: 0, temporary: 1, 'not recorded': 22 }], ['final', 'approved', { final: 1, recorded: 0, temporary: 0, 'not recorded': 22 }]] as const)('one %s voice reads the same on the tile and in the room', (_, take, voices) => {
    const q = quests(take);
    expect(q.voices).toEqual(voices);
    expect(q.rows).toHaveLength(1);
    expect(`${q.sub}.`).toBe(q.rows[0].detail?.voice);
    expect(q.rows[0].linesTemporary).toBe(voices.temporary);
  });
});

it('a lore facet nobody has read for is not known, never not written', () => {
  const g = lantern(), fx = floorFixture('rtai').lore;
  if (!fx) throw new Error('the rtai fixture carries lore');
  const lore = { ...fx };
  delete lore.game;
  must(setLore(G, lore, o()));
  const s = sumsOf(buildL0(g)).find((x) => x.id === 'codex'), k = fx.counts;
  const all = (f: 'missing' | 'unknown') => k.characters.facets.all[f] + k.places.facets.all[f] + k.factions.facets.all[f];
  expect(s?.progress?.todo).toBe(all('missing'));
  expect(s?.progress?.unknown).toBe(all('unknown'));
});
