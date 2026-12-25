// @vitest-environment node
/** The light copy each starter lane works in, cloned from a checkout whose path holds a space (as in "C:/Users/Jo Doe"). */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cloneFolders } from '../../../scripts/showcase-build/clone.mjs';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const top = makeTempDir('poof clone ');
afterAll(() => { fs.rmSync(top, { recursive: true, force: true }); });

describe('cloneFolders', () => {
  it('copies only the named folders, from and to a path with a space', () => {
    const repo = path.join(top, 'my repo');
    for (const d of ['standard', 'docs/knowledge', 'src']) { fs.mkdirSync(path.join(repo, d), { recursive: true }); fs.writeFileSync(path.join(repo, d, 'f.txt'), d); }
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-C', repo, ...a], { stdio: 'pipe' });
    git('init', '-q'); git('add', '.'); git('commit', '-q', '-m', 'one');
    const to = path.join(top, 'lane one', 'poof');
    fs.mkdirSync(path.dirname(to));
    cloneFolders(repo, to, ['standard', 'docs/knowledge']);
    expect(fs.readFileSync(path.join(to, 'standard', 'f.txt'), 'utf8')).toBe('standard');
    expect(fs.existsSync(path.join(to, 'docs', 'knowledge', 'f.txt'))).toBe(true);
    expect(fs.existsSync(path.join(to, 'src'))).toBe(false);
  });
  it('throws with git\'s own words when the clone fails', () => {
    expect(() => cloneFolders(path.join(top, 'not here'), path.join(top, 'x'), ['a'])).toThrow(/git clone[\s\S]*not here/);
  });
});

describe('lane.mjs', () => {
  it('exits 1 when Codex never started a session', () => {
    const dir = path.join(top, 'lane two');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'BRIEF.md'), 'build it');
    // No codex can be found on this PATH, so nothing is launched. cmd.exe itself is found through ComSpec.
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const k of Object.keys(env)) if (k.toLowerCase() === 'path') delete env[k];
    env.PATH = top;
    const r = spawnSync(process.execPath, [path.resolve('scripts/showcase-build/lane.mjs'), '--cwd', dir, '--brief', path.join(dir, 'BRIEF.md'), '--hours', '0.01', '--yes'],
      { encoding: 'utf8', cwd: top, env });
    expect(r.stdout).toMatch(/turn 1 ended code [1-9]/);
    expect(r.stdout).toContain('no Codex session was started');
    expect(r.status).toBe(1);
  });
});
