// @vitest-environment node
/** `.mcp.json` and scripts/pof-mcp.mjs: a session opened in a copy of this repository gets Poof's tools, wherever that copy is. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const dir = makeTempDir('pof-mcp-launcher-');
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const entry = (JSON.parse(fs.readFileSync('.mcp.json', 'utf8')) as { mcpServers: Record<string, { command: string; args: string[] }> }).mcpServers['pof-mcp'];
/** The file the entry starts, as Claude Code reads it: the variable is not set in its own environment, so its default counts. */
const started = entry.args[0].replace(/\$\{CLAUDE_PROJECT_DIR:-([^}]*)\}/, '$1');

/** A copy of the repository at `at`, with what the entry needs of it. */
function copy(at: string) {
  for (const f of ['scripts/pof-mcp.mjs', 'scripts/tool-path.mjs']) put(path.join(at, f), fs.readFileSync(f, 'utf8'));
  return at;
}
const build = (at: string, says: string) => put(path.join(at, 'tools/pof-mcp/dist/index.js'), `console.log(${JSON.stringify(says)});`);
const open = (at: string) => spawnSync(process.execPath, [started], { cwd: at, encoding: 'utf8' });

describe('Poof\u2019s tools for a session opened in this repository', () => {
  it('the committed entry names no folder of one computer, and starts a file that is here', () => {
    expect(entry.command).toBe('node');
    expect(path.win32.isAbsolute(started) || path.posix.isAbsolute(started)).toBe(false);
    expect(fs.existsSync(started)).toBe(true);
    expect(fs.readFileSync('.mcp.json', 'utf8').toLowerCase()).not.toContain(os.homedir().toLowerCase().replaceAll('\\', '\\\\'));
  });

  it('starts the tools of the copy it is in; a worktree uses those of the main checkout around it', () => {
    const main = copy(path.join(dir, 'a copy')), tree = copy(path.join(main, '.claude/worktrees/one'));
    build(main, 'main');
    put(path.join(tree, '.git'), `gitdir: ${main.replace(/\\/g, '/')}/.git/worktrees/one\n`);
    expect(open(main)).toMatchObject({ status: 0, stdout: 'main\n' });
    expect(open(tree)).toMatchObject({ status: 0, stdout: 'main\n' });
    build(tree, 'own');
    expect(open(tree).stdout).toBe('own\n');
  });

  it('says what to run when the tools are not built, on the channel that is not the protocol\u2019s', () => {
    const r = open(copy(path.join(dir, 'fresh')));
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/not built.*npm install.*npm run build/);
    expect(r.stderr).toContain(path.join('fresh', 'tools', 'pof-mcp'));
  });
});
