// @vitest-environment node
/** scripts/gap-loop/batch-inject.mjs run as the CLI against a stand-in app on a free port. No model, no real app. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

type Row = { catalogId: string; entityId: string; step: string; data: Record<string, unknown> };
type Post = { url: string; body: { entityId: string; status?: string; verdict?: string; data?: Record<string, unknown> } };
const STORED: Row[] = [
  { catalogId: 'items', entityId: 'sword', step: 'Icon', data: { palette: 'sword steel' } },
  { catalogId: 'items', entityId: 'bow', step: 'Icon', data: { palette: 'bow yew' } },
];
const undo: (() => void)[] = [];
afterEach(() => { for (const u of undo.splice(0)) u(); });

async function inject(opts: { score: number; readFails?: boolean; writeFails?: boolean }): Promise<{ code: number | null; posts: Post[] }> {
  const posts: Post[] = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET') {
      if (opts.readFails) return send(500, { success: false, error: 'database is locked' });
      const entity = url.searchParams.get('entityId');
      return send(200, { success: true, data: STORED.filter((r) => !entity || r.entityId === entity) });
    }
    let text = '';
    req.on('data', (d) => { text += d; });
    req.on('end', () => {
      posts.push({ url: url.pathname, body: JSON.parse(text) });
      if (opts.writeFails) return send(400, { success: false, error: 'refused' });
      return send(200, { success: true, data: { status: JSON.parse(text).status } });
    });
  });
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poof-inject-'));
  undo.push(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(dir, 'i.jpg'), 'jpg');
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify([{ id: 'x', file: path.join(dir, 'i.jpg'), catalogId: 'items', entityId: 'bow', step: 'Icon', prompt: 'p' }]));
  fs.writeFileSync(path.join(dir, 'raw.txt'), `POF_VLM_ITEM=${JSON.stringify({ id: 'x', score: opts.score })}\n`);
  const child = spawn(process.execPath, ['scripts/gap-loop/batch-inject.mjs', path.join(dir, 'manifest.json'), path.join(dir, 'raw.txt')],
    { env: { ...process.env, POF_ORIGIN: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }, stdio: 'ignore' });
  const code = await new Promise<number | null>((r) => { child.on('close', r); });
  return { code, posts };
}

describe('batch-inject', () => {
  it('merges the image into the entity it was made for, not the first one with that step', async () => {
    const { code, posts } = await inject({ score: 8 });
    const art = posts.find((p) => p.url === '/api/pipeline-artifacts')?.body;
    expect(art?.entityId).toBe('bow');
    expect(art?.data?.palette).toBe('bow yew');
    expect(art?.status).toBe('pass');
    expect(code).toBe(0);
  });
  it('sends an image that missed the gate as a fail in both records', async () => {
    const { posts } = await inject({ score: 3 });
    expect(posts.map((p) => p.body.status ?? p.body.verdict)).toEqual(['fail', 'fail']);
  });
  it('writes nothing over the stored step when it could not be read, and exits 1', async () => {
    const { code, posts } = await inject({ score: 8, readFails: true });
    expect(posts).toEqual([]);
    expect(code).toBe(1);
  });
  it('exits 1 when the app refuses a write', async () => {
    expect((await inject({ score: 8, writeFails: true })).code).toBe(1);
  });
});
