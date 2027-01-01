/** "Played in the game": the newest test of the quest speaks alone, else what the act plan marks; never a decision's. */
import { mkdirSync, rmSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildL2Page } from '@/lib/floor/read/l2';
import { citedBeat } from '@/lib/floor/read/l2/questCite';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import type { QuestItem } from '@/lib/floor/model/l2/quest';
import { addQuestEvidence } from '@/lib/game-status/questEvidence';
import { setProduction } from '@/lib/game-status/productionWrites';
import { addEvidence, setMeta } from '@/lib/game-status/writes';
import { questPackage, write, writeQuest } from '@/__tests__/lib/games/quests/questFixture';
import { checkFile, commitIn } from '@/__tests__/helpers/keptReport';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai', Q = 'fax-jam';
let base: string;
let db: Database.Database;
let hour = 0;
const now = () => new Date(Date.UTC(2026, 11, 25, hour++));

const beats = ['b1', 'b2'].map((id) => ({ id, title: id, summary: 's', objective: { verb: 'go' }, lineIds: [] }));
beforeEach(() => {
  hour = 0;
  base = makeTempDir('floor-played-');
  vi.stubEnv('POF_GAMES_ROOT', base);
  vi.stubEnv('POF_GAME_ROOT_GTAI', path.join(base, 'game'));
  db = new Database(':memory:');
  setMeta(G, { pitch: 'Robots', engine: 'godot' }, { db, now: now() });
  writeQuest(base, Q, { pkg: questPackage(Q, { beats }) });
  // A check file of the commit the game is at: until 2027-01-01 `{"pass":true}` was enough here.
  mkdirSync(path.join(base, 'game'), { recursive: true });
  write(base, 'game/build/run.json', checkFile(G, commitIn(path.join(base, 'game'))));
});
afterEach(() => { db.close(); vi.unstubAllEnvs(); rmSync(base, { recursive: true, force: true }); });

const plan = (...marks: { state: 'done' | 'partial' | 'todo'; note: string }[]) => {
  const r = setProduction(G, { acts: [{ id: 'act1', label: 'Act 1', beats: marks.map((m, i) => ({ label: `Step ${i}`, ...m })) }], characters: [], inventory: [] }, { db, now: now() });
  if (!r.ok) throw new Error(r.error);
};
function game(): FloorGame {
  const g = floorGame(G, { db, now: now(), root: path.join(base, 'game') });
  if (!g.ok) throw new Error(g.error.error);
  return g.data;
}
const played = () => (buildL2Page(game(), 'quest', Q)?.item as QuestItem).production.at(-1)!;
const test = (passed: boolean, runRef?: string, quest = Q) => addQuestEvidence(G, { quest, name: 'whole run', passed, ...(runRef ? { runRef } : {}) }, { db, now: now() });

describe('with no test of the quest recorded', () => {
  it('is missing, partial or reported by what the act plan marks, never done', () => {
    expect(played()).toMatchObject({ key: 'inGame', state: 'missing' });
    plan({ state: 'done', note: 'b1' });
    expect(played()).toMatchObject({ state: 'partial', detail: expect.stringContaining('1 of 2 beats') });
    plan({ state: 'done', note: 'b1' }, { state: 'done', note: 'b2' });
    expect(played()).toMatchObject({ state: 'reported', detail: expect.stringContaining('all 2 beats done') });
  });
});

describe('the newest test of the quest', () => {
  it('is done with a file that stands, and names it and the date', () => {
    expect(test(true, 'build/run.json')).toMatchObject({ ok: true, data: { historyId: expect.any(Number) } });
    expect(played()).toMatchObject({ state: 'done', detail: expect.stringMatching(/whole run.*25 Dec 2026.*build\/run\.json/) });
    unlinkSync(path.join(base, 'game/build/run.json'));
    expect(played().state).toBe('reported');
  });
  it('is only reported without a file, and says so to the writer', () => {
    expect(test(true)).toMatchObject({ ok: true, data: { notProven: expect.stringContaining('names no file') } });
    expect(played().state).toBe('reported');
  });
  it('is only reported when its file does not say what it counted', () => {
    write(base, 'game/build/run.json', '{"pass":true}');
    expect(test(true, 'build/run.json')).toMatchObject({ ok: true, data: { notProven: expect.stringContaining('build/run.json is not a check file Poof can read') } });
    expect(played()).toMatchObject({ state: 'reported', detail: expect.stringContaining('is not a check file') });
  });
  it('speaks alone: a failed run outweighs an older pass and the act plan', () => {
    plan({ state: 'done', note: 'b1' }, { state: 'done', note: 'b2' });
    test(true, 'build/run.json');
    test(false, 'build/run.json');
    expect(played()).toMatchObject({ state: 'partial', detail: expect.stringContaining('did not pass') });
  });
  it('is refused for a quest the game has not, or beside a decision', () => {
    expect(test(true, undefined, 'fax-jams')).toMatchObject({ ok: false, error: expect.stringContaining('Did you mean "fax-jam"?') });
    expect(addQuestEvidence(G, { quest: Q, dimension: 'tech.tests', name: 'x', passed: true }, { db })).toMatchObject({ ok: false });
    expect(addEvidence(G, { name: 'x', passed: true } as never, { db })).toMatchObject({ ok: false, error: expect.stringContaining('exactly one of dimension and quest') });
  });
  it('is no check of a decision', () => {
    test(false);
    expect(db.prepare('SELECT count(*) AS n FROM gs_evidence').get()).toEqual({ n: 0 });
    const hall = game().snapshot!;
    expect(Object.values(hall.dimensions).flatMap((d) => d.failing ?? [])).toEqual([]);
    expect(Object.keys(hall.dimensions).filter((k) => k.startsWith('quest'))).toEqual([]);
  });
});

describe('a citation', () => {
  const act = (note: string) => ({ act: { id: 'act1' }, beat: { note } }) as never;
  const docs = [questPackage('a', { beats }), questPackage('c', { beats })];
  it('counts only when it can be of one quest', () => {
    expect(citedBeat(docs, act('b1 done'))).toBeUndefined();
    expect(citedBeat(docs, act('c b1 done'))?.quest.id).toBe('c');
    expect(citedBeat(docs.slice(0, 1), act('b1 done'))?.beat.id).toBe('b1');
    expect(citedBeat(docs.slice(0, 1), act('b12 done'))).toBeUndefined();
  });
});
