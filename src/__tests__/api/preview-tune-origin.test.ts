import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const upsert = vi.hoisted(() => vi.fn((row: unknown) => row));
vi.mock('@/lib/pipeline-artifacts-db', async (load) => ({ ...(await load<object>()), upsertArtifact: upsert }));
import { OPTIONS, POST } from '@/app/api/preview/tune/route';
import { PREVIEW_HYDRATABLE_CATALOGS } from '@/lib/preview/browser-mirror';

const catalogId = PREVIEW_HYDRATABLE_CATALOGS[0];
const tune = (headers: Record<string, string>) => new NextRequest('http://localhost:3000/api/preview/tune', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify({ catalogId, entityId: 'e1', step: 's1', data: { a: 1 }, ueAssets: [], status: 'pending', tier: 'L0' }),
});

describe('POST /api/preview/tune: what it stores', () => {
  it('goes through the one artifact door: stamped with who wrote it, and unverified data says so', async () => {
    upsert.mockClear();
    expect((await POST(tune({}))).status).toBe(200);
    const row = upsert.mock.calls[0][0] as { data: { _provenance?: { engine?: string } }; reason?: string };
    expect(row.data._provenance?.engine).toBeTruthy();
    expect(row.reason).toMatch(/^UNGRADED:/);
  });
});

describe('POST /api/preview/tune: which pages may write', () => {
  it.each(['https://example.com', 'http://localhost.example.com', 'http://192.168.1.20:3000', 'null'])('refuses a page from %s and stores nothing', async (origin) => {
    upsert.mockClear();
    const r = await POST(tune({ origin }));
    expect(r.status).toBe(403);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each(['http://localhost:5173', 'http://127.0.0.1:8080', 'http://[::1]:4000'])('takes a preview served from %s', async (origin) => {
    upsert.mockClear();
    const r = await POST(tune({ origin }));
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('takes a caller that is no page (no Origin header)', async () => {
    expect((await POST(tune({}))).status).toBe(200);
  });

  it('the preflight answers a local page only', async () => {
    const ask = (origin: string) => OPTIONS(new NextRequest('http://localhost:3000/api/preview/tune', { method: 'OPTIONS', headers: { origin } }));
    expect((await ask('http://localhost:5173')).headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    expect((await ask('https://example.com')).headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
