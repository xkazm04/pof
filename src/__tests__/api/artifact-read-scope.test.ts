/**
 * `?entityId=` names one entity (badly). The artifact, summary and lifecycle reads answered it with
 * the WHOLE catalog, so a caller that lost its id read other entities' work as this one's.
 */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-artifact-read-scope-${process.pid}.db`;
});

import { GET as artifacts } from '@/app/api/pipeline-artifacts/route';
import { GET as summary } from '@/app/api/pipeline-artifacts/summary/route';
import { GET as lifecycle } from '@/app/api/catalog/lifecycle/route';

const get = (h: (r: NextRequest) => Promise<Response>, qs: string) => h(new NextRequest(`http://localhost/api/x?${qs}`));

describe.each([['pipeline-artifacts', artifacts], ['pipeline-artifacts/summary', summary], ['catalog/lifecycle', lifecycle]])('GET /api/%s', (_name, handler) => {
  it('refuses an empty entityId instead of answering for the whole catalog', async () => {
    const res = await get(handler, 'catalogId=items&entityId=');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('entityId');
  });

  it('still reads a catalog, and one entity', async () => {
    expect((await get(handler, 'catalogId=items')).status).toBe(200);
    expect((await get(handler, 'catalogId=items&entityId=item-1')).status).toBe(200);
  });
});
