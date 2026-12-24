/** The sample game shows the shared catalog's quests: the ones of its Quests room, a title and a state, nothing made up. */
import fs from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-story-cat-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { floorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildStory } from '@/lib/floor/read/story';
import { FloorStorySchema } from '@/lib/floor/model/story';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { emptyRecords, putRecord } from '../read/recordRows';

afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('catalog quests', () => {
  it('match the Quests room', () => {
    emptyRecords();
    putRecord('quests', { id: 'old-debt', name: 'An old debt' } as Parameters<typeof putRecord>[1]);
    const g = floorGame('pof');
    if (!g.ok) throw new Error('no game');
    const s = FloorStorySchema.parse(buildStory(g.data)), rows = buildL1(g.data, 'quests')!.rows;
    expect(s.quests.filter((q) => q.kind === 'quest').map((q) => [q.id, q.title])).toEqual(rows.map((r) => [r.id, r.name]));
    expect(s.quests.find((q) => q.id === 'old-debt')).toMatchObject({ act: null, place: null, line: null, needs: [], page: { room: 'quests', kind: 'questmap', key: 'old-debt' } });
  });
});
