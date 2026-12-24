/** A game with quest files and a composed campaign: the same quests and states as its Quests and acts rooms. */
import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-story-gtai-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildStory } from '@/lib/floor/read/story';
import { FloorStorySchema, type FloorStory } from '@/lib/floor/model/story';
import { setProduction } from '@/lib/game-status/productionWrites';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';

const G = 'gtai';
const read = (): FloorGame => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return g.data; };
const story = (): FloorStory => FloorStorySchema.parse(buildStory(read()));

beforeAll(() => { setMeta(G, { pitch: 'Robots', engine: 'godot' }); });
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the composed campaign', () => {
  it('has the quests of the Quests room and the arc as the main story', () => {
    const s = story(), rows = buildL1(read(), 'quests')!.rows.filter((r) => r.kind === 'quest');
    expect(s.quests.filter((q) => q.kind === 'quest').map((q) => [`quest:${q.id}`, q.state])).toEqual(rows.map((r) => [r.id, r.coverage.quest]));
    expect(s.quests.find((q) => q.id === 'collect-call')).toMatchObject({ act: 'act1', page: { room: 'quests', kind: 'quest', key: 'collect-call' } });
    expect(s.quests.find((q) => q.id === 'collect-call')?.steps?.length).toBeGreaterThan(0);
    expect(s.lines.length).toBeGreaterThan(0);
    const main = s.quests.filter((q) => q.kind === 'main');
    expect(main.length).toBeGreaterThan(5);
    const locked = s.quests.find((q) => q.id === 'arc:act3.betrayal');
    expect(locked?.you?.say).toBe('Yours to decide. Realising it would decide who betrays Rivet.');
    expect(s.sources.join(' ')).toContain('campaign arc');
  });

  it('gives way to the recorded acts: one act list', () => {
    const r = setProduction(G, { acts: [{ id: 'act1', label: 'Act 1', beats: [{ label: 'The call', state: 'todo', note: 'b2-payphone' }] }] });
    expect(r.ok).toBe(true);
    const s = story(), beats = buildL1(read(), 'acts')!.rows.filter((x) => x.kind === 'beat');
    expect(s.quests.filter((q) => q.kind === 'main').map((q) => q.title)).toEqual(beats.map((b) => b.name));
    expect(s.acts.filter((a) => a.title === 'Act 1')).toHaveLength(1);
    expect(s.quests.find((q) => q.kind === 'main')?.summary).toContain('A moment of the quest');
  });
});
