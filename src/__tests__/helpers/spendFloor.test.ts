/**
 * One planted attempt of each kind the floor refuses. Nothing here can start or reach anything even if the floor
 * failed: the programs are in a folder that does not exist and the hosts are reserved for documentation.
 */
import { describe, expect, it, vi } from 'vitest';
import { exec, execFile, execFileSync, execSync, fork, spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

const floor = createRequire(import.meta.url)('./spendFloor.cjs') as {
  paidIn(words: string[]): string | null; paidInLine(line: string): string | null;
};
const NOWHERE = 'C:/no-such-folder-for-the-floor';
const REFUSED = /A test may not start/;

describe('the floor refuses a paid program', () => {
  it.each(['claude', 'codex', 'grok', 'UnrealEditor-Cmd', 'Unity', 'Godot_v4.3-stable_win64', 'blender'])('%s', (name) => {
    expect(() => spawn(`${NOWHERE}/${name}.exe`, ['--version'])).toThrow(REFUSED);
    expect(() => spawnSync(`${NOWHERE}/${name}`)).toThrow(REFUSED);
  });

  it('through every way of starting one', async () => {
    const bin = `${NOWHERE}/claude`;
    expect(() => exec(`"${bin}" -p hi`)).toThrow(REFUSED);
    expect(() => execSync(`cd . && "${bin}" -p hi`)).toThrow(REFUSED);
    expect(() => execFile(bin, ['-p'])).toThrow(REFUSED);
    expect(() => execFileSync(bin)).toThrow(REFUSED);
    expect(() => promisify(execFile)(bin)).toThrow(REFUSED);
    expect(() => spawn(`"${bin}"`, ['-p'], { shell: true })).toThrow(REFUSED);
    expect(() => spawn('cmd.exe', ['/d', '/s', '/c', `"${bin}" -p`])).toThrow(REFUSED);
    expect(() => fork(`${NOWHERE}/node_modules/@openai/codex/bin/codex.js`, [], { execPath: `${NOWHERE}/codex` })).toThrow(REFUSED);
    expect(() => spawn(process.execPath, [`${NOWHERE}/node_modules/@anthropic-ai/claude-code/cli.js`])).toThrow(REFUSED);
  });

  it('reads the command line the app builds, and leaves other programs alone', () => {
    expect(floor.paidInLine('claude -p --output-format stream-json')).toBe('claude');
    expect(floor.paidInLine('where claude')).toBeNull();
    expect(floor.paidInLine('git commit -m "claude wrote it"')).toBeNull();
    expect(floor.paidIn(['node', 'fake-claude.js'])).toBeNull();
  });

  it('lets a bare name that no folder of the PATH holds fail as not installed', () => {
    const env = { SystemRoot: process.env.SystemRoot, PATH: NOWHERE } as unknown as NodeJS.ProcessEnv;
    expect(spawnSync('grok', ['--version'], { env, cwd: import.meta.dirname }).error).toMatchObject({ code: 'ENOENT' });
  });

  it('also inside a node process the test starts, with its own environment or not', () => {
    const script = `try { require('node:child_process').spawn('${NOWHERE}/blender') } catch (e) { process.stdout.write(e.message) }`;
    for (const env of [undefined, { SystemRoot: process.env.SystemRoot } as unknown as NodeJS.ProcessEnv]) {
      expect(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8', env })).toMatch(REFUSED);
    }
  });
});

describe('the floor refuses a request off this machine', () => {
  it('through fetch', async () => {
    const failed = await fetch('http://192.0.2.1:80/x').then(() => null, (e: Error) => e);
    expect(String((failed?.cause as Error | undefined)?.message)).toMatch(/A test may not call 192\.0\.2\.1:80/);
  });

  it('through node:http and https by name', async () => {
    expect(() => http.get('http://paid.example.invalid/x')).toThrow(/may not call paid\.example\.invalid:80/);
    const failed = await fetch('https://api.example.invalid/x').then(() => null, (e: Error) => e);
    expect(String((failed?.cause as Error | undefined)?.message)).toMatch(/may not call api\.example\.invalid:443/);
  });

  it('to the running Poof, unless the test names that address', () => {
    vi.stubEnv('POF_APP_ORIGIN', '');
    vi.stubEnv('POOF_APP_ORIGIN', '');
    expect(() => http.get('http://127.0.0.1:3001/api/games')).toThrow(/where the running Poof answers/);
    vi.unstubAllEnvs();
  });

  it('but not to a server the test runs itself', async () => {
    const server = http.createServer((_req, res) => res.end('ok'));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as { port: number };
    try {
      expect(await (await fetch(`http://localhost:${port}/`)).text()).toBe('ok');
    } finally {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
  });
});
