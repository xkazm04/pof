import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readLanesBoardLive } from '@/lib/games/runners/liveBoard';
import { readLanesBoard } from '@/lib/games/runners/readRunners';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const NOW = new Date('2026-11-03T12:00:00');
const LANES = ['a', 'b', 'c', 'd', 'e', 'f'];
let tmp = '';

/** One runner root with six lanes, each with a worktree and one session log. */
beforeEach(() => {
  tmp = makeTempDir('pof-live-board-');
  fs.writeFileSync(path.join(tmp, 'night.json'), JSON.stringify({ common: 'c.md', lanes: LANES.map((id) => ({ id, cwd: path.join(tmp, `wt-${id}`), brief: 'b.md' })) }));
  for (const id of LANES) {
    fs.mkdirSync(path.join(tmp, `wt-${id}`));
    fs.mkdirSync(path.join(tmp, 'logs', id), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'logs', id, 'iter-001.jsonl'), '{}');
  }
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** What git says: a branch in the tip line, except for lane f, whose branch needs a question of its own. */
const answer = (cwd: string, args: string[]) => {
  if (args[0] !== 'log') return 'n-asked';
  if (args[1].startsWith('--since=')) return 'aaa\nbbb';
  return `sha-${path.basename(cwd)}\x1fthe tip\x1f2026-11-03T11:50:00+01:00\x1f${cwd.endsWith('-f') ? '' : 'HEAD -> n-tip'}`;
};

it('answers the same board as the blocking read, with at most four git processes at once and no question asked twice', async () => {
  const asked: string[] = [];
  let running = 0;
  let most = 0;
  const git = async (cwd: string, args: string[]) => {
    asked.push(JSON.stringify([cwd, ...args]));
    most = Math.max(most, ++running);
    await new Promise((r) => setTimeout(r, 2));
    running--;
    return answer(cwd, args);
  };
  const config = { roots: [tmp] };
  const live = await readLanesBoardLive('gtai', { now: () => NOW, config, git });
  expect(live).toEqual(readLanesBoard('gtai', { now: () => NOW, config, git: answer }));
  expect(live.roots[0].lanes.map((l) => [l.branch, l.commitsThisRun])).toEqual([...Array(5).fill(['n-tip', 2]), ['n-asked', 2]]);
  expect(most).toBe(4);
  expect(new Set(asked).size).toBe(asked.length);
});

it('a git that never answers leaves the lane without a commit, not without a board', async () => {
  const live = await readLanesBoardLive('gtai', { now: () => NOW, config: { roots: [tmp] }, git: async () => '' });
  expect(live.roots[0].lanes).toHaveLength(6);
  expect(live.roots[0].lanes[0]).not.toHaveProperty('lastCommit');
});

it('identifies a damaged lane state and still reads every other lane', async () => {
  const stateFile = (id: string) => path.join(tmp, 'logs', id, 'state.json');
  const session = { n: 1, code: 0, billing: 'api', costUsd: 2 };
  const history = Array.from({ length: 1_000 }, (_, i) => ({ ...session, n: i + 1 }));
  fs.writeFileSync(stateFile('b'), JSON.stringify({ iterations: history }));
  fs.writeFileSync(stateFile('c'), JSON.stringify({ iterations: [] }));
  fs.writeFileSync(stateFile('a'), JSON.stringify({ iterations: [session] }));
  const readLanes = async () => (await readLanesBoardLive('gtai', {
    now: () => NOW, config: { roots: [tmp] }, git: async () => '',
  })).roots[0].lanes;
  const before = await readLanes();
  expect(before[0]).toMatchObject({ id: 'a', iterations: 1, costUsd: 2 });
  expect(before[1]).toMatchObject({ id: 'b', iterations: 1_000, costUsd: 2_000 });
  expect(before[2]).toMatchObject({ id: 'c', iterations: 0 });
  expect(before[3]).toMatchObject({ id: 'd', iterations: 0 });
  expect(before[2].stateUnreadable).toBeUndefined();
  expect(before[3].stateUnreadable).toBeUndefined();

  fs.writeFileSync(stateFile('a'), JSON.stringify({ iterations: [...history, null] }));
  const [damaged, ...others] = await readLanes();
  expect(damaged).toMatchObject({
    id: 'a',
    stateUnreadable: expect.stringContaining('logs/a/state.json can not be read (iterations[1000] is not a JSON object)'),
  });
  expect(others).toEqual(before.slice(1));
});
