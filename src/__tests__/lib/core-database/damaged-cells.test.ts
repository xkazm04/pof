/**
 * One JSON cell that can not be read costs its own row and nothing else: the row keeps its place by its id, the list
 * around it is still served, nothing reads as better than it is, and writing the row again repairs it.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-vitest/damaged-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/pof.db`;
  process.env.POF_VOICE_DIR = `${dir}/voice`;
});
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import { DELETE as graphDELETE, GET as graphGET } from '@/app/api/story/graphs/[graphId]/route';
import { getDb } from '@/lib/db';
import { listStudioWaiting } from '@/lib/decision-studio/ownerWaiting';
import { openExploration, submit } from '@/lib/decision-studio/studio';
import { logger } from '@/lib/logger';
import { listStoryGraphs, saveStoryGraph } from '@/lib/story/story-db-conn';
import type { StoryGraph } from '@/lib/story/types';
import { addStockCandidate } from '@/lib/voice/design';
import { approvalRefusal } from '@/lib/voice/approval';
import { queueEntries, syncQueue, voiceCtx } from '@/lib/voice/lineQueue';
import { editTakeProfile } from '@/lib/voice/profileEdit';
import { generateTakes, type TakeDeps } from '@/lib/voice/takes';
import { castVoice, createVoiceDb, getTake, listLines, listVoiceChanges, listVoices, setVerdict, verdictFeed } from '@/lib/voice/voice-db';
import { makeFixtureRoot, writeQuest } from '../voice/voiceFixture';

afterAll(() => { getDb().close(); fs.rmSync(String(process.env.POF_VOICE_DIR), { recursive: true, force: true }); });
beforeEach(() => { vi.spyOn(logger, 'warn').mockImplementation(() => undefined); });

/** What a power cut leaves: half of the text. */
const HALF = '{"model":"eleven_v3","spe';

describe('the voice room', () => {
  let db: Database.Database;
  let root: string;
  const synth = vi.fn(async (r: { text: string }) => ({ bytes: Buffer.from('mp3'), format: 'mp3' as const, sentText: r.text, chars: r.text.length }));
  const deps: TakeDeps = { synth, createVoice: async () => 'made', measure: async () => ({ durationMs: 1000, loudnessLufs: -18, maxSilenceMs: 100 }), now: () => 1000 };
  const line = (id: string) => queueEntries(db, 'gtai', syncQueue(db, 'gtai', root)).find((e) => e.lineId === id)!;
  const take = () => generateTakes(db, { gameId: 'gtai', questId: 'zulu', lineId: 'z1', n: 1, direction: '' }, deps);

  beforeEach(async () => {
    synth.mockClear();
    db = new Database(':memory:');
    createVoiceDb(db);
    root = makeFixtureRoot();
    writeQuest(root, 'zulu', 'act1', '2026-11-02T00:00:00Z', [{ id: 'z1', speaker: 'dock-guard', text: 'He has got a NAIL GUN!' }]);
    syncQueue(db, 'gtai', root);
  });

  async function proven() {
    const v = addStockCandidate(db, 'gtai', 'dock-guard', 'stock-g', 'Chris', null);
    castVoice(db, v.id);
    expect(editTakeProfile(db, 'gtai', root, v.id, { model: 'eleven_v3', speed: 1, stability: 0.5, style: 0 }).ok).toBe(true);
    const r = await take();
    if (!r.ok) throw new Error(r.error);
    setVerdict(db, r.data[0].id, 'approved', null);
    expect(line('z1').state).toBe('proven');
    return { voice: v.id, take: r.data[0].id };
  }

  it('a voice whose take profile is damaged proves nothing, spends nothing, and is repaired by saving it again', async () => {
    const made = await proven();
    db.prepare('UPDATE voice_voices SET takeProfile = ? WHERE id = ?').run(HALF, made.voice);
    expect(listVoices(db, 'gtai').map((v) => v.id)).toContain(made.voice);
    expect(line('z1').state).toBe('no-takes');
    synth.mockClear();
    expect(await take()).toMatchObject({ ok: false, error: expect.stringContaining('can not be read') });
    expect(synth).not.toHaveBeenCalled();
    expect(editTakeProfile(db, 'gtai', root, made.voice, { model: 'eleven_v3', speed: 1, stability: 0.5, style: 0 }).ok).toBe(true);
    expect(line('z1').state).toBe('proven');
  });

  it('a damaged take profile stands for nothing: not a recipe to load, and not the match of a damaged take', async () => {
    const made = await proven();
    for (const bad of [HALF, '{"model":"eleven_v3"}', '[]']) {
      db.prepare('UPDATE voice_voices SET takeProfile = ? WHERE id = ?').run(bad, made.voice);
      expect(listVoices(db, 'gtai').find((v) => v.id === made.voice)).toMatchObject({ takeProfile: null, profileUnreadable: true });
    }
    db.prepare('UPDATE voice_takes SET settings = ? WHERE id = ?').run(HALF, made.take);
    expect(line('z1').state).toBe('no-takes');
    const z1 = listLines(db, 'gtai').find((l) => l.lineId === 'z1')!;
    expect(approvalRefusal(getTake(db, made.take)!, z1, voiceCtx(db, 'gtai'))).toMatch(/^The take profile of Chris can not be read\./);
    // Cleared, the voice has none again, and says so.
    expect(editTakeProfile(db, 'gtai', root, made.voice, null).ok).toBe(true);
    expect(listVoices(db, 'gtai').find((v) => v.id === made.voice)).not.toHaveProperty('profileUnreadable');
  });

  it('damaged settings, previews, purpose and history keep their rows', async () => {
    const made = await proven();
    db.prepare('UPDATE voice_takes SET settings = ? WHERE id = ?').run(HALF, made.take);
    db.prepare('UPDATE voice_voices SET previews = ? WHERE id = ?').run('[{', made.voice);
    db.prepare("UPDATE voice_lines SET purpose = '[', whenTags = '['").run();
    db.prepare("UPDATE voice_changes SET after = '{'").run();
    expect(line('z1')).toMatchObject({ state: 'no-takes', purpose: [], when: [] });
    expect(listVoices(db, 'gtai')[0].previews).toEqual([]);
    expect(listVoiceChanges(db, 'gtai', 'dock-guard').length).toBeGreaterThan(0);
    expect(verdictFeed(db, 'gtai')).toMatchObject([{ takeId: made.take, model: 'not readable' }]);
    // The owner's verdict is recorded and answered.
    expect(setVerdict(db, made.take, 'rejected', 'no')).toMatchObject({ verdict: 'rejected' });
    expect(getTake(db, made.take)?.verdict).toBe('rejected');
  });
});

it("the agent's list of what the owner did survives a damaged notice", () => {
  const game = 'gtai';
  const ids = (['look.animation', 'vision.pitch'] as const).map((dimension) => {
    const e = openExploration(game, dimension, `What about ${dimension}?`);
    if (!e.ok) throw new Error(e.error);
    expect(submit(game, { explorationId: e.data.id, verdicts: [], park: true })).toMatchObject({ ok: true });
    return e.data.id;
  });
  getDb().prepare("UPDATE studio_notices SET variant_ids = '[', words_json = '[' WHERE exploration_id = ?").run(ids[0]);
  const items = listStudioWaiting(game);
  expect(items).toHaveLength(2);
  expect(items[0]).toMatchObject({ kind: 'set-aside', explorationId: ids[0], words: [expect.stringContaining('can not be read')] });
  expect(items[1]).toMatchObject({ kind: 'set-aside', explorationId: ids[1] });
  // The owner's next change on the same question is taken too.
  expect(submit(game, { explorationId: ids[0], verdicts: [], park: false })).toMatchObject({ ok: true });
});

it('a damaged story graph is listed, says so when opened, and is repaired by importing it again or can be deleted', async () => {
  const graph = (graphId: string) => ({ project: 'p', graphId, name: graphId, revision: 1, format: 'x', nodes: [], edges: [] }) as unknown as StoryGraph;
  const save = (id: string) => saveStoryGraph(graph(id), `h-${id}`, []);
  const open = (id: string) => graphGET(new NextRequest(`http://localhost/api/story/graphs/${id}`), { params: Promise.resolve({ graphId: id }) });
  expect([save('a'), save('b')]).toMatchObject([{ ok: true }, { ok: true }]);
  getDb().prepare("UPDATE story_graphs SET json = '{', unknown_kinds = '[' WHERE graph_id = 'a'").run();
  expect(listStoryGraphs('p').map((g) => g.graphId).sort()).toEqual(['a', 'b']);
  const res = await open('a');
  expect([res.status, await res.json()]).toMatchObject([409, { success: false, error: expect.stringContaining('can not be read') }]);
  expect(save('a')).toMatchObject({ ok: true, data: { status: 'replaced' } });
  expect((await open('a')).status).toBe(200);
  getDb().prepare("UPDATE story_graphs SET json = '{' WHERE graph_id = 'a'").run();
  const gone = await graphDELETE(new NextRequest('http://localhost/api/story/graphs/a', { method: 'DELETE' }), { params: Promise.resolve({ graphId: 'a' }) });
  expect(gone.status).toBe(200);
  expect(listStoryGraphs('p').map((g) => g.graphId)).toEqual(['b']);
});
