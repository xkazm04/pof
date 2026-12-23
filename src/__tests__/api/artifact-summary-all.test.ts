/**
 * `?all=1`: the whole-project summary read in one request. /status asked once per catalog (35
 * requests over six connections), and the first tab could not paint until the last one landed.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-artifact-summary-all-${process.pid}.db`;
});

import { GET } from '@/app/api/pipeline-artifacts/summary/route';
import { upsertArtifact } from '@/lib/pipeline-artifacts-db';
import { getDb } from '@/lib/db';

const get = async (qs: string) => {
  const res = await GET(new NextRequest(`http://localhost/api/pipeline-artifacts/summary?${qs}`));
  return { status: res.status, body: await res.json() };
};
const put = (catalogId: string, entityId: string) =>
  upsertArtifact({ catalogId, entityId, step: 'Concept Brief', data: { brief: entityId }, ueAssets: [], status: 'pass', tier: 'L0' });

beforeAll(() => { put('items', 'i1'); put('items', 'i2'); put('bestiary', 'b1'); });

describe('GET /api/pipeline-artifacts/summary?all=1', () => {
  it('answers every catalog with exactly the rows its own read gives', async () => {
    const all = await get('all=1');
    expect(all.status).toBe(200);
    expect(Object.keys(all.body.data.catalogs).sort()).toEqual(['bestiary', 'items']);
    for (const id of ['items', 'bestiary']) {
      expect(all.body.data.catalogs[id].rows).toEqual((await get(`catalogId=${id}`)).body.data);
    }
  });

  it('an absent, empty or mixed scope is refused, never widened to every catalog', async () => {
    for (const qs of ['', 'catalogId=', 'all=', 'all=0', 'all=true', 'all=1&catalogId=items', 'all=1&catalogId=', 'all=1&entityId=i1', 'all=1&entityId=']) {
      expect((await get(qs)).status, qs || '(no query)').toBe(400);
    }
  });

  it('one unreadable catalog reports its own error and the others still answer', async () => {
    getDb().prepare("UPDATE pipeline_artifacts SET data = '{broken', content_hash = NULL WHERE catalog_id = 'bestiary'").run();
    const { status, body } = await get('all=1');
    expect(status).toBe(200);
    expect(body.data.catalogs.bestiary.error).toContain('unreadable');
    expect(body.data.catalogs.items.rows).toHaveLength(2);
  });
});
