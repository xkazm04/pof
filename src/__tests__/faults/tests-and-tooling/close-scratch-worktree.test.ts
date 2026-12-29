import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

it('preserves uncommitted files when scratch itself is an unreadable worktree', () => {
  const home = makeTempDir('poof-runs-');
  const scratch = join(home, '.pof', 'games', 'demo', 'runs', 'capture', 'scratch');
  mkdirSync(scratch, { recursive: true });
  const draft = join(scratch, 'draft.txt');
  const contents = 'Uncommitted capture script';
  writeFileSync(draft, contents);
  // The linked checkout is still on disk, but its Git metadata is gone.
  writeFileSync(join(scratch, '.git'), 'gitdir: missing-worktree-metadata\n');

  const result = spawnSync(process.execPath, [
    resolve('scripts/runs/game-runs.mjs'), 'close', 'demo', 'capture',
  ], {
    encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home, GIT_OPTIONAL_LOCKS: '0' },
  });

  expect(result.status, result.stdout + result.stderr).toBe(1);
  expect(existsSync(draft), 'The draft should survive closing the run').toBe(true);
  expect(readFileSync(draft, 'utf8')).toBe(contents);
});
