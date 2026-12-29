import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { readLanesBoardLive } from '@/lib/games/runners/liveBoard';

it('reports a damaged lane state and still returns the other lanes', async () => {
  const root = makeTempDir('pof-fault-lanes-');
  const cwd = path.join(root, 'worktree');
  const stateDir = path.join(root, 'logs', 'combat');
  fs.mkdirSync(cwd);
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(path.join(root, 'night.json'), JSON.stringify({
    common: 'briefs/common.md',
    lanes: [
      { id: 'combat', cwd, brief: 'briefs/combat.md' },
      { id: 'story', cwd, brief: 'briefs/story.md' },
    ],
  }));
  const stateFile = path.join(stateDir, 'state.json');
  fs.writeFileSync(stateFile, JSON.stringify({ lane: 'combat', iterations: [{ n: 1, code: 0 }] }));
  const readBoard = () => readLanesBoardLive('gtai', { config: { roots: [root] }, git: async () => '' });
  expect((await readBoard()).roots[0]?.lanes.find((lane) => lane.id === 'combat')?.iterations).toBe(1);

  fs.writeFileSync(stateFile, JSON.stringify({ lane: 'combat', iterations: [{ n: 1, code: 0 }, null] }));

  await expect(readBoard()).resolves.toMatchObject({
    roots: expect.arrayContaining([expect.objectContaining({
      lanes: expect.arrayContaining([
        expect.objectContaining({ id: 'combat', stateUnreadable: expect.stringContaining('state.json') }),
        expect.objectContaining({ id: 'story' }),
      ]),
    })]),
  });
});
