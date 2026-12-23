import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

const listDeferredArtifacts = vi.hoisted(() => vi.fn(() => []));
vi.mock('@/lib/pipeline-artifacts-db', async (orig) => ({ ...(await orig<object>()), listDeferredArtifacts, getArtifact: () => null, upsertArtifact: vi.fn() }));
import { POST } from '@/app/api/pipeline-artifacts/drain/route';

const post = (body: object) => POST(new NextRequest('http://localhost/api/pipeline-artifacts/drain', { method: 'POST', body: JSON.stringify(body) }));

describe('a supplied screenshot shows one entity', () => {
  it.each([
    [{}], [{ catalogId: 'items' }], [{ entityId: 'sword' }], [{ catalogId: 'items', entityIds: ['a', 'b'] }],
  ])('refuses the scope %j and collects nothing', async (scope) => {
    listDeferredArtifacts.mockClear();
    const res = await post({ ...scope, screenshotPath: 'C:/shot.png' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('screenshotPath');
    expect(listDeferredArtifacts).not.toHaveBeenCalled();
  });

  it.each([[{ catalogId: 'items', entityId: 'a' }], [{ catalogId: 'items', entityIds: ['a'] }]])('accepts %j', async (scope) => {
    expect((await post({ ...scope, screenshotPath: 'C:/shot.png' })).status).toBe(200);
  });
});
