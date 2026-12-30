/**
 * The MCP config a session Poof starts is spawned with (`dispatch/pofMcpConfig.ts`): pof-mcp and nothing else, the one
 * this Poof has built, in the folder the config has always been in (`~/.pof/studio`, here a temp folder).
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { ensurePofMcpConfig, pofMcpConfigForTurn, pofMcpConfigPath } from '@/lib/dispatch/pofMcpConfig';

let root: string;
let env: Record<string, string>;
const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const server = (checkout: string) => path.join(checkout, 'tools', 'pof-mcp', 'dist', 'index.js');
beforeEach(() => {
  root = makeTempDir('pof-mcp-config-');
  // What the repository's own .mcp.json says is for a session opened in it, and never what a hidden run is given.
  put(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { 'pof-mcp': { command: 'node', args: ['C:/somebody/else/index.js'] }, 'unreal-official': { url: 'http://127.0.0.1:1/mcp' } } }));
  put(server(root), '');
  env = { POF_GAMES_ROOT: root, POF_DB_PATH: path.join(root, 'home', 'pof.db') };
});
const read = () => JSON.parse(fs.readFileSync(pofMcpConfigPath(env), 'utf8')).mcpServers;

describe('the MCP config of a session Poof starts', () => {
  it('lies in the studio folder beside the database, unless POF_STUDIO_DIR names another', () => {
    expect(pofMcpConfigPath(env)).toBe(path.join(path.dirname(env.POF_DB_PATH), 'studio', 'mcp.json'));
    expect(pofMcpConfigPath({ ...env, POF_STUDIO_DIR: 'X:/own' })).toBe(path.join('X:/own', 'mcp.json'));
  });

  it('writes only pof-mcp, the one of this Poof, with the request origin, and rewrites only when the origin changes', () => {
    const a = ensurePofMcpConfig('http://127.0.0.1:3001', { env });
    expect(a).toEqual({ ok: true, data: { path: pofMcpConfigPath(env), changed: true } });
    expect(read()).toEqual({ 'pof-mcp': { type: 'stdio', command: process.execPath, args: [server(root)], env: { POF_MCP_TOOL_GROUPS: 'status,decide,story', POF_APP_ORIGIN: 'http://127.0.0.1:3001' } } });
    const same = ensurePofMcpConfig('http://127.0.0.1:3001', { env });
    expect(same.ok && same.data.changed).toBe(false);
    const moved = ensurePofMcpConfig('http://localhost:3005', { env: { ...env, POF_OPERATOR_TOKEN: 'tok' } });
    expect(moved.ok && moved.data.changed).toBe(true);
    expect(read()['pof-mcp'].env).toMatchObject({ POF_APP_ORIGIN: 'http://localhost:3005', POF_OPERATOR_TOKEN: 'tok' });
  });

  it('refuses an origin that is not http(s)://host[:port]', () => {
    expect(ensurePofMcpConfig('http://x.test/path?q=1', { env }).ok).toBe(false);
    expect(ensurePofMcpConfig('file:///etc', { env }).ok).toBe(false);
  });

  it('a turn uses the file that is there, and writes one for this server when there is none', () => {
    const first = pofMcpConfigForTurn({ env });
    expect(first).toEqual({ ok: true, data: pofMcpConfigPath(env) });
    expect(read()['pof-mcp'].env.POF_APP_ORIGIN).toMatch(/^http:/);
    ensurePofMcpConfig('http://localhost:3005', { env });
    expect(pofMcpConfigForTurn({ env })).toEqual(first);
    expect(read()['pof-mcp'].env.POF_APP_ORIGIN).toBe('http://localhost:3005');
  });

  it('a turn gets the token of today, at the address the owner was last on', () => {
    ensurePofMcpConfig('http://localhost:3005', { env: { ...env, POF_OPERATOR_TOKEN: 'old' } });
    expect(pofMcpConfigForTurn({ env: { ...env, POF_OPERATOR_TOKEN: 'new' } }).ok).toBe(true);
    expect(read()['pof-mcp']).toMatchObject({ args: [server(root)], env: { POF_APP_ORIGIN: 'http://localhost:3005', POF_OPERATOR_TOKEN: 'new' } });
    fs.writeFileSync(pofMcpConfigPath(env), 'half written');
    expect(pofMcpConfigForTurn({ env }).ok).toBe(true);
    expect(read()['pof-mcp'].args).toEqual([server(root)]);
  });

  it('refuses a turn while the tools are not built, says what to do, and keeps the address for afterwards', () => {
    fs.rmSync(server(root));
    expect(ensurePofMcpConfig('http://localhost:3005', { env }).ok).toBe(true);
    const r = pofMcpConfigForTurn({ env });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain(path.join(root, 'tools', 'pof-mcp'));
    expect(!r.ok && r.error).toMatch(/npm install.*npm run build.*Resume/);
    put(server(root), '');
    expect(pofMcpConfigForTurn({ env }).ok).toBe(true);
    expect(read()['pof-mcp'].env.POF_APP_ORIGIN).toBe('http://localhost:3005');
  });

  it('a git worktree, which has no built tools, uses those of the main checkout around it', () => {
    const tree = path.join(root, '.claude', 'worktrees', 'one');
    put(path.join(tree, '.git'), `gitdir: ${root.replace(/\\/g, '/')}/.git/worktrees/one\n`);
    expect(pofMcpConfigForTurn({ env, repoRoot: tree }).ok).toBe(true);
    expect(read()['pof-mcp'].args).toEqual([server(root)]);
    put(server(tree), '');
    expect(pofMcpConfigForTurn({ env, repoRoot: tree }).ok).toBe(true);
    expect(read()['pof-mcp'].args).toEqual([server(tree)]);
  });
});
