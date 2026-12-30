// @vitest-environment node
/** scripts/runs/game-runs.mjs close, run as the CLI over a throwaway home folder. Nothing here reads the real ~/.pof. */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const SCRIPT = path.resolve('scripts/runs/game-runs.mjs');
const homes: string[] = [];
afterEach(() => { for (const h of homes.splice(0)) fs.rmSync(h, { recursive: true, force: true }); });

function home(): { home: string; area: string; run: string } {
  const h = makeTempDir('poof-runs-');
  homes.push(h);
  const area = path.join(h, '.pof', 'games', 'demo');
  const run = path.join(area, 'runs', 'n1');
  put(path.join(run, 'scratch', 'frame.jpg'));
  put(path.join(run, 'deliverables', 'report.md'));
  return { home: h, area, run };
}
function put(f: string, body = 'x'): void { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); }
function close(h: string, ...args: string[]): { code: number | null; text: string } {
  const r = spawnSync(process.execPath, [SCRIPT, 'close', ...args], { encoding: 'utf8', env: { ...process.env, USERPROFILE: h, HOME: h } });
  return { code: r.status, text: r.stdout + r.stderr };
}
/** A repo with one commit and a linked worktree at `at`, listed in the run's worktrees.json unless told not to. */
function worktree(h: string, run: string, at: string, listed = true): string {
  const repo = path.join(h, 'repo');
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-C', repo, ...a], { stdio: 'pipe' });
  fs.mkdirSync(repo, { recursive: true });
  git('init', '-q');
  put(path.join(repo, 'a.txt'));
  git('add', 'a.txt');
  git('commit', '-q', '-m', 'one');
  git('worktree', 'add', '-q', '-b', 'lane', at);
  if (listed) put(path.join(run, 'worktrees.json'), JSON.stringify([at]));
  return at;
}

describe('game-runs close', () => {
  it('deletes scratch, removes a clean worktree and keeps the deliverables', () => {
    const { home: h, run } = home();
    const wt = worktree(h, run, path.join(h, 'wt'));
    expect(close(h, 'demo', 'n1').code).toBe(0);
    expect(fs.existsSync(path.join(run, 'scratch'))).toBe(false);
    expect(fs.existsSync(wt)).toBe(false);
    expect(fs.existsSync(path.join(run, 'deliverables', 'report.md'))).toBe(true);
  });

  it.each(['..', '.', '../runs/n1/..', 'n1/..', '...'])('refuses the run id %s and deletes nothing', (id) => {
    const { home: h, area, run } = home();
    put(path.join(area, 'scratch', 'kept.png'));
    put(path.join(area, 'runs', 'scratch', 'kept.png'));
    expect(close(h, 'demo', id).code).toBe(1);
    expect(fs.existsSync(path.join(area, 'scratch', 'kept.png'))).toBe(true);
    expect(fs.existsSync(path.join(area, 'runs', 'scratch', 'kept.png'))).toBe(true);
    expect(fs.existsSync(path.join(run, 'scratch', 'frame.jpg'))).toBe(true);
  });

  it('refuses a game id that climbs out of the games folder', () => {
    const { home: h } = home();
    put(path.join(h, '.pof', 'runs', 'n1', 'scratch', 'kept.png'));
    expect(close(h, '..', 'n1').code).toBe(1);
    expect(fs.existsSync(path.join(h, '.pof', 'runs', 'n1', 'scratch', 'kept.png'))).toBe(true);
  });

  it('keeps a worktree git cannot read, says so and exits 1', () => {
    const { home: h, run } = home();
    const wt = worktree(h, run, path.join(h, 'wt'));
    put(path.join(wt, 'unsaved.txt'));
    fs.writeFileSync(path.join(h, 'repo', '.git', 'worktrees', 'wt', 'index'), 'not an index');
    const r = close(h, 'demo', 'n1');
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/kept worktree .*git could not read it/);
    expect(fs.existsSync(path.join(wt, 'unsaved.txt'))).toBe(true);
  });

  it.each([true, false])('keeps scratch while a worktree inside it has uncommitted changes (listed: %s)', (listed) => {
    const { home: h, run } = home();
    const wt = worktree(h, run, path.join(run, 'scratch', 'lane', 'wt'), listed);
    put(path.join(wt, 'unsaved.txt'));
    const r = close(h, 'demo', 'n1');
    expect(fs.existsSync(path.join(wt, 'unsaved.txt'))).toBe(true);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/kept scratch/);
  });

  it('keeps uncommitted files when scratch itself is an unreadable worktree', () => {
    const { home: h, run } = home();
    const scratch = path.join(run, 'scratch');
    const draft = path.join(scratch, 'draft.txt');
    const contents = 'Uncommitted capture script';
    put(draft, contents);
    put(path.join(scratch, '.git'), 'gitdir: missing-worktree-metadata\n');

    const result = close(h, 'demo', 'n1');
    expect(result.code, result.text).toBe(1);
    expect(fs.readFileSync(draft, 'utf8')).toBe(contents);
  });

  it('stops before deleting anything when worktrees.json is broken', () => {
    const { home: h, run } = home();
    put(path.join(run, 'worktrees.json'), '["C:/a",');
    expect(close(h, 'demo', 'n1').code).toBe(1);
    expect(fs.existsSync(path.join(run, 'scratch', 'frame.jpg'))).toBe(true);
  });
});
