/** The example an agent is shown (`poof_status_guide { topic: "story" }`) is taken by the real writer and reaches the map. */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-story-guide-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { floorGame } from '@/lib/floor/read/game';
import { buildStory } from '@/lib/floor/read/story';
import { FloorStorySchema } from '@/lib/floor/model/story';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';

const load = () => import(path.resolve(process.cwd(), 'tools/pof-mcp/src/tools/storyGuide.ts')) as Promise<{ STORY_EXAMPLE: object; STORY_GUIDE: string }>;
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('the story guide', () => {
  it('shows an example that is written as it stands and reads with nothing missing', async () => {
    const id = 'lamp-bay', root = path.join(TMP, 'games', id), { STORY_EXAMPLE, STORY_GUIDE } = await load();
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id, title: 'Lamp Bay', engine: { kind: 'unity' } }));
    expect(registerGame(root)).toMatchObject({ ok: true });
    expect(setRecords(id, STORY_EXAMPLE)).toMatchObject({ ok: true });
    const game = floorGame(id);
    if (!game.ok) throw new Error(game.error.error);
    const story = FloorStorySchema.parse(buildStory(game.data));
    expect(story.quests.map((q) => [q.id, q.act, q.needs])).toEqual([['lamp-oil', 'act1', []], ['first-light', 'act1', ['lamp-oil']]]);
    expect(story.problems).toEqual([]);
    expect(story.notRecorded).toEqual({ act: 0, place: 0, line: 0, needs: 0, order: 0 });
    for (const word of ['act', 'place', 'storyline', 'needs', 'after', 'steps', 'choice']) expect(STORY_GUIDE).toContain(`\`${word}\``);
  });
});
