/** Rollback against a real git repo: the failed area is gone, kept on a tag, and the run's own records stay. */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { makeTempDir } from '../../helpers/temp-dirs';
import { createCheckpointer } from '@/lib/harness/checkpoint';

const git = (repo: string, ...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

async function repoWithGreenArea(ignoreState = false) {
  const repo = makeTempDir('cp-roll-');
  git(repo, 'init', '-b', 'main');
  for (const [k, v] of [['user.email', 'h@test.local'], ['user.name', 'H'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git(repo, 'config', k, v);
  const write = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text); };
  const read = (f: string) => fs.readFileSync(path.join(repo, f), 'utf-8');
  write('Source/Good.cpp', 'v1');
  if (ignoreState) write('.gitignore', '.harness/\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-m', 'base');
  write('.harness/progress.json', '["a"]');
  const cp = createCheckpointer('run-1', repo, undefined, null, path.join(repo, '.harness'));
  expect(await cp.init()).toBe(true);
  write('Source/Good.cpp', 'v2');
  const green = (await cp.commitArea('a', 1))!;
  return { repo, write, read, cp, green };
}

describe('rollbackToLastGreen on a real repo', () => {
  it('removes the files the failed area added, and keeps its work on a tag', async () => {
    const { repo, write, read, cp, green } = await repoWithGreenArea();
    write('Source/Broken.cpp', 'does not compile');
    write('Source/Good.cpp', 'broken edit');
    expect(await cp.rollbackToLastGreen()).toBe(green.sha);
    expect(fs.existsSync(path.join(repo, 'Source/Broken.cpp'))).toBe(false);
    expect(read('Source/Good.cpp')).toBe('v2');
    const tag = git(repo, 'tag', '-l', 'harness/run-1/discarded-*');
    expect(tag).not.toBe('');
    expect(git(repo, 'show', `${tag}:Source/Broken.cpp`)).toBe('does not compile');
    expect(git(repo, 'rev-parse', 'HEAD')).toBe(green.sha);
  });

  it.each([false, true])('leaves the run\'s own records as they are (state folder ignored by git: %s)', async (ignored) => {
    const { repo, write, read, cp } = await repoWithGreenArea(ignored);
    write('.harness/progress.json', '["a","b failed","b failed"]');
    write('Source/Broken.cpp', 'x');
    await cp.rollbackToLastGreen();
    expect(read('.harness/progress.json')).toBe('["a","b failed","b failed"]');
    expect(git(repo, 'ls-files', '.harness')).toBe('');
  });
});

it('a project in a subfolder: a green edit elsewhere in the repo survives a rollback', async () => {
  const { repo, write, read } = await repoWithGreenArea();
  const project = path.join(repo, 'game');
  write('game/a.txt', '1');
  const cp = createCheckpointer('run-2', project, undefined, null, path.join(project, '.harness'));
  expect(await cp.init()).toBe(true);
  write('Source/Good.cpp', 'v3');
  write('game/.harness/progress.json', '[]');
  await cp.commitArea('a', 1);
  write('game/b.txt', 'bad');
  await cp.rollbackToLastGreen();
  expect(read('Source/Good.cpp')).toBe('v3');
  expect(fs.existsSync(path.join(project, 'b.txt'))).toBe(false);
  expect(read('game/.harness/progress.json')).toBe('[]');
}, 60_000);
