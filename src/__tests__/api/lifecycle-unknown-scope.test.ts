/**
 * /api/catalog/lifecycle answers 404 for a catalog or entity nobody holds. It answered 200 with a
 * made-up `planned` view for any string, and POST sync then WROTE a lifecycle row for it.
 */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-lifecycle-scope-${process.pid}.db`;
});

import { GET, POST } from '@/app/api/catalog/lifecycle/route';
import { seededEntities } from '@/lib/catalog/seed';
import { getLifecycle, upsertLifecycle } from '@/lib/catalog-db';
import { upsertArtifact } from '@/lib/pipeline-artifacts-db';

const URL = 'http://localhost/api/catalog/lifecycle';
const get = (qs: string) => GET(new NextRequest(`${URL}?${qs}`));
const sync = (body: Record<string, unknown>) => POST(new NextRequest(URL, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'sync', ...body }),
}));

describe('/api/catalog/lifecycle: unknown scope', () => {
  it('404s an unknown catalog on GET and POST', async () => {
    expect((await get('catalogId=itemz')).status).toBe(404);
    expect((await sync({ catalogId: 'itemz' })).status).toBe(404);
  });

  it('404s an unknown entity and writes no row for it', async () => {
    const res = await sync({ catalogId: 'items', entityId: 'item-typo' });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toContain('item-typo');
    expect(getLifecycle('items', 'item-typo')).toBeNull();
    expect((await get('catalogId=items&entityId=item-typo')).status).toBe(404);
  });

  it('refuses an entityId that is not a string instead of syncing the whole catalog', async () => {
    expect((await sync({ catalogId: 'items', entityId: 42 })).status).toBe(400);
    expect((await sync({ catalogId: 'items', entityId: '' })).status).toBe(400);
  });

  it('answers for an unregistered catalog that only holds lifecycle rows, as GET /api/catalog does', async () => {
    upsertLifecycle({ catalogId: 'synthetic-rows', entityId: 'p1', lifecycle: 'generated', ueAssets: [] });
    expect((await get('catalogId=synthetic-rows')).status).toBe(200);
    expect((await get('catalogId=synthetic-rows&entityId=p1')).status).toBe(200);
  });

  it('still answers for a seed, and for an unseeded entity that holds artifacts', async () => {
    expect((await get(`catalogId=items&entityId=${seededEntities('items')[0].id}`)).status).toBe(200);
    upsertArtifact({ catalogId: 'items', entityId: 'draft-1', step: 'Economy', data: {}, ueAssets: [], status: 'pass' });
    expect((await sync({ catalogId: 'items', entityId: 'draft-1' })).status).toBe(200);
    expect((await get('catalogId=items')).status).toBe(200);
  });
});
