import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/pipeline-artifacts-db', () => ({ listDeferredArtifacts: () => [] }));
import { GET, POST } from '@/app/api/ue-test-scaffold/route';

const URL_ = 'http://localhost/api/ue-test-scaffold';

describe('a scope key that does not parse', () => {
  it.each(['tier=L9', 'entityId=', 'tier=l3'])('is refused on GET: %s', async (q) => {
    const res = await GET(new NextRequest(`${URL_}?${q}`));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain(q.split('=')[0]);
  });
  it.each([{ tier: 'L9' }, { entityId: 42 }, { entityIds: [] }])('is refused on POST: %j', async (body) => {
    expect((await POST(new NextRequest(URL_, { method: 'POST', body: JSON.stringify(body) }))).status).toBe(400);
  });
  it('leaves a good or absent scope alone', async () => {
    expect((await GET(new NextRequest(`${URL_}?tier=L3&catalogId=items`))).status).toBe(200);
    expect((await POST(new NextRequest(URL_, { method: 'POST' }))).status).toBe(200);
  });
});
