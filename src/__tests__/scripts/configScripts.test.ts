// @vitest-environment node
/** scripts/{apply,get}-config.ts and realize-text.ts run as CLIs against a stand-in app: a refusal is a failure. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { appOrigin } from '../../../scripts/app.mjs';

type Reply = { get?: unknown; post?: unknown; status?: number };
const undo: (() => void)[] = [];
afterEach(() => { for (const u of undo.splice(0)) u(); });

async function cli(script: string, args: string[], reply: Reply, files: Record<string, unknown> = {}): Promise<{ code: number | null; out: string; err: string; tokens: unknown[] }> {
  const tokens: unknown[] = [];
  const server = http.createServer((req, res) => {
    if (req.method === 'POST') tokens.push(req.headers['x-operator-token']);
    req.resume();
    res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.method === 'POST' ? reply.post : reply.get));
  });
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); });
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'poof-config-'));
  undo.push(() => { server.close(); fs.rmSync(cwd, { recursive: true, force: true }); });
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); fs.writeFileSync(path.join(cwd, f), JSON.stringify(body)); }
  const child = spawn(process.execPath, ['--no-warnings', path.resolve('scripts', script), ...args],
    { cwd, env: { ...process.env, POF_JUDGE_ORIGIN: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, POF_OPERATOR_TOKEN: 'tok' } });
  let out = ''; let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const code = await new Promise<number | null>((r) => { child.on('close', r); });
  return { code, out, err, tokens };
}
const refused = { success: false, error: 'operator token required' };
const APPLY = ['--catalog', 'items', '--entity', 'item-1', '--step', 'Brief', '--file', 'c.json'];
const TEXT = { '.claude/quality-hardening/text-a.json': { subject: 'items :: Brief', bestContent: { a: 1 }, bestScore: 91 } };
const row = { success: true, data: [{ entityId: 'item-1', step: 'Brief', data: { a: 1 } }] };

describe('config scripts', () => {
  it('apply-config sends the operator token and exits 0 when it was applied', async () => {
    const r = await cli('apply-config.ts', APPLY, { post: { success: true, data: { status: 'pass' } } }, { 'c.json': {} });
    expect(r.tokens).toEqual(['tok']);
    expect(r.code).toBe(0);
  });
  it('apply-config exits 1 when the app refused', async () => {
    const r = await cli('apply-config.ts', APPLY, { status: 401, post: refused }, { 'c.json': {} });
    expect(r.code).toBe(1);
    expect(r.err).toContain('operator token required');
  });
  it('get-config exits 1, with nothing on stdout, when the app failed or there is no such artifact', async () => {
    const down = await cli('get-config.ts', ['--catalog', 'items'], { status: 500, get: { success: false, error: 'database is locked' } });
    expect([down.code, down.out]).toEqual([1, '']);
    const none = await cli('get-config.ts', ['--catalog', 'items', '--step', 'Nope'], { get: row });
    expect([none.code, none.out]).toEqual([1, '']);
  });
  it('get-config prints the config it was asked for', async () => {
    const r = await cli('get-config.ts', ['--catalog', 'items', '--step', 'Brief'], { get: row });
    expect(JSON.parse(r.out)).toEqual({ a: 1 });
    expect(r.code).toBe(0);
  });
  it('realize-text exits 1 when a deliverable was not applied, 0 when all were', async () => {
    expect((await cli('realize-text.ts', [], { get: row, post: refused }, TEXT)).code).toBe(1);
    expect((await cli('realize-text.ts', [], { get: { success: true, data: [] } }, TEXT)).code).toBe(1);
    expect((await cli('realize-text.ts', [], { get: row, post: { success: true, data: { status: 'pass' } } }, TEXT)).code).toBe(0);
  });
});

describe('appOrigin', () => {
  it('is the documented port unless told otherwise', () => {
    expect(appOrigin([], {})).toBe('http://localhost:3001');
    expect(appOrigin(['POF_JUDGE_ORIGIN'], { POF_JUDGE_ORIGIN: 'http://h:1/', POF_ORIGIN: 'http://h:2' })).toBe('http://h:1');
    expect(appOrigin(['POF_JUDGE_ORIGIN'], { POF_ORIGIN: 'http://h:2' })).toBe('http://h:2');
  });
  it('is the only place a script writes the default down', () => {
    const all = (fs.readdirSync('scripts', { recursive: true }) as string[]).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|mjs)$/.test(f));
    expect(all.filter((f) => /localhost:(3000|3007)/.test(fs.readFileSync(path.join('scripts', f), 'utf8')))).toEqual([]);
  });
});
