/**
 * The Blender bridge runs Python with full OS access (`/api/blender-mcp/execute`) and opens a
 * raw TCP socket on `connect`. Both sit behind `requireOperator`, and connect accepts only a
 * loopback host and a valid port, so a cross-site request can neither run code nor turn the
 * server into a probe of an arbitrary address. `status` only probes and stays open.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ok } from '@/types/result';

const svc = {
  connect: vi.fn(async (host?: string, port?: number) => ok({ host: host ?? 'localhost', port: port ?? 9876, connected: true })),
  disconnect: vi.fn(),
  getStatus: vi.fn(() => ({ host: 'localhost', port: 9876, connected: false })),
  probe: vi.fn(async () => ({ host: 'localhost', port: 9876, connected: false })),
  executeCode: vi.fn<(code: string) => Promise<ReturnType<typeof ok<{ result: string }>>>>(async () => ok({ result: 'ran' })),
  generateHyper3D: vi.fn(async () => ok({ jobId: 'job-1', status: 'pending' })),
  generateHunyuan3D: vi.fn(async () => ok({ jobId: 'job-2', status: 'pending' })),
  importGeneratedAsset: vi.fn(async () => ok({ objectName: 'Crate' })),
  downloadPolyHaven: vi.fn(async () => ok({ objectName: 'rock' })),
  downloadSketchfab: vi.fn(async () => ok({ objectName: 'chair' })),
};

vi.mock('@/lib/blender-mcp/service', () => ({ getService: () => svc }));

const { POST: execute } = await import('@/app/api/blender-mcp/execute/route');
const { POST: generate } = await import('@/app/api/blender-mcp/generate/route');
const { POST: importJob } = await import('@/app/api/blender-mcp/generate/import/route');
const { POST: download } = await import('@/app/api/blender-mcp/assets/download/route');

function req(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost:3001${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', host: 'localhost:3001', ...headers },
    body: JSON.stringify(body),
  });
}

const FOREIGN = { origin: 'https://evil.example' };
const SAME = { origin: 'http://localhost:3001' };
const savedToken = process.env.POF_OPERATOR_TOKEN;

beforeEach(() => {
  delete process.env.POF_OPERATOR_TOKEN;
  for (const fn of Object.values(svc)) fn.mockClear();
});

afterEach(() => {
  if (savedToken === undefined) delete process.env.POF_OPERATOR_TOKEN;
  else process.env.POF_OPERATOR_TOKEN = savedToken;
});

describe('POST /api/blender-mcp/execute — operator guard', () => {
  it('refuses a foreign Origin with 403 and runs nothing', async () => {
    const res = await execute(req('/api/blender-mcp/execute', { code: 'import os' }, FOREIGN));
    expect(res.status).toBe(403);
    expect(svc.executeCode).not.toHaveBeenCalled();
  });

  it('refuses a call without the operator token when one is configured', async () => {
    process.env.POF_OPERATOR_TOKEN = 'secret';
    const res = await execute(req('/api/blender-mcp/execute', { code: 'print(1)' }));
    expect(res.status).toBe(401);
    expect(svc.executeCode).not.toHaveBeenCalled();
  });

  it('runs same-origin code', async () => {
    const res = await execute(req('/api/blender-mcp/execute', { code: 'print(1)' }, SAME));
    expect(res.status).toBe(200);
    expect(svc.executeCode).toHaveBeenCalledWith('print(1)');
  });
});


// generate starts a PAID provider job, import writes into the live scene, and download
// pulls a remote asset to disk and imports it: all three are guarded like execute.
describe('POST generate / generate/import / assets/download — operator guard', () => {
  const cases = [
    ['/api/blender-mcp/generate', generate, { provider: 'hyper3d', prompt: 'crate' }, svc.generateHyper3D],
    ['/api/blender-mcp/generate/import', importJob, { jobId: 'job-guard', provider: 'hyper3d' }, svc.importGeneratedAsset],
    ['/api/blender-mcp/assets/download', download, { source: 'polyhaven', id: 'rock' }, svc.downloadPolyHaven],
  ] as const;

  it.each(cases)('%s refuses a foreign Origin with 403 and calls nothing', async (path, handler, body, call) => {
    const res = await handler(req(path, body, FOREIGN));
    expect(res.status).toBe(403);
    expect(call).not.toHaveBeenCalled();
  });

  it.each(cases)('%s refuses a tokenless call when a token is configured', async (path, handler, body, call) => {
    process.env.POF_OPERATOR_TOKEN = 'secret';
    const res = await handler(req(path, body));
    expect(res.status).toBe(401);
    expect(call).not.toHaveBeenCalled();
  });

  it.each(cases)('%s runs a same-origin call', async (path, handler, body, call) => {
    const res = await handler(req(path, body, SAME));
    expect(res.status).toBeLessThan(300);
    expect(call).toHaveBeenCalledTimes(1);
  });
});
