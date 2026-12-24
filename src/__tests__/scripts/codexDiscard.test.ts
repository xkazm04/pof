// @vitest-environment node
/** scripts/codex/dispatch.ts discard over a throwaway repo and codex home: it says discarded only when the work is gone. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const homes: string[] = [];
const argv = process.argv;
afterEach(() => { process.argv = argv; vi.restoreAllMocks(); vi.unstubAllEnvs(); for (const h of homes.splice(0)) fs.rmSync(h, { recursive: true, force: true }); });

function setup(): { home: string; repo: string; wt: string; git: (...a: string[]) => string; status: () => string } {
  const home = makeTempDir('poof-codex-');
  homes.push(home);
  const repo = path.join(home, 'repo');
  const wt = path.join(home, 'wt', 'cx-1');
  fs.mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-C', repo, ...a], { encoding: 'utf8', stdio: 'pipe' });
  git('init', '-q');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
  git('add', 'a.txt');
  git('commit', '-q', '-m', 'one');
  git('worktree', 'add', '-q', '-b', 'codex/cx-1', wt);
  const state = path.join(home, 'runs', 'cx-1', 'state.json');
  fs.mkdirSync(path.dirname(state), { recursive: true });
  fs.writeFileSync(state, JSON.stringify({ status: 'done', cwd: wt, task: { access: 'write-verified', repo, scope: [], title: 't' } }));
  return { home, repo, wt, git, status: () => (JSON.parse(fs.readFileSync(state, 'utf8')) as { status: string }).status };
}
/** The dispatcher runs its command as it loads, so each call loads it afresh. */
async function discard(home: string): Promise<{ status: number; text: string }> {
  const lines: string[] = []; let status: number | null = null;
  vi.stubEnv('POF_CODEX_HOME', home);
  vi.spyOn(process, 'exit').mockImplementation(((code?: number) => { status = code ?? 0; }) as never);
  for (const m of ['log', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a) => { lines.push(a.map(String).join(' ')); });
  process.argv = ['node', 'dispatch.ts', 'discard', 'cx-1'];
  vi.resetModules();
  await import('../../../scripts/codex/dispatch');
  await vi.waitFor(() => expect(status !== null || lines.length > 0).toBe(true));
  return { status: status ?? 0, text: lines.join('\n') };
}

describe('codex discard', () => {
  it('removes the worktree and its branch', async () => {
    const s = setup();
    expect((await discard(s.home)).status).toBe(0);
    expect(fs.existsSync(s.wt)).toBe(false);
    expect(s.git('branch', '--list', 'codex/cx-1')).toBe('');
    expect(s.status()).toBe('discarded');
  });
  it('exits 1 and keeps the state when git could not remove the worktree', async () => {
    const s = setup();
    s.git('worktree', 'lock', s.wt);
    const r = await discard(s.home);
    expect(fs.existsSync(s.wt)).toBe(true);
    expect(r.status).toBe(1);
    expect(r.text).toContain('locked');
    expect(s.status()).toBe('done');
  });
});
