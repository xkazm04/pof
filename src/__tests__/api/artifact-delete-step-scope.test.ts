/**
 * DELETE /api/pipeline-artifacts?…&step= named ONE step (badly) and purged the WHOLE entity: every
 * artifact, revision and verdict, with no way back. A step that was sent must name one.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-delete-step-scope-${process.pid}.db`;
});

import { DELETE } from '@/app/api/pipeline-artifacts/route';
import { purgeEntity } from '@/lib/catalog/artifact-purge';
import { listArtifacts, upsertArtifact } from '@/lib/pipeline-artifacts-db';

const CAT = 'delete-step-scope-test';
const del = (qs: string) => DELETE(new NextRequest(`http://localhost/api/pipeline-artifacts?catalogId=${CAT}&entityId=e1${qs}`, { method: 'DELETE' }));

beforeEach(() => {
  for (const step of ['Alpha', 'Beta']) {
    upsertArtifact({ catalogId: CAT, entityId: 'e1', step, data: { v: 1 }, ueAssets: [], status: 'pass', tier: 'L0' });
  }
});

describe('DELETE /api/pipeline-artifacts: an empty step', () => {
  it.each(['&step=', '&step=%20'])('refuses "%s" and deletes nothing', async (qs) => {
    const res = await del(qs);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('step');
    expect(listArtifacts(CAT, 'e1')).toHaveLength(2);
  });

  it('purgeEntity given an empty step removes nothing', () => {
    expect(purgeEntity(CAT, 'e1', '').artifacts).toBe(0);
    expect(listArtifacts(CAT, 'e1')).toHaveLength(2);
  });

  it('still deletes one step, and the entity when no step is sent', async () => {
    expect((await (await del('&step=Alpha')).json()).data.deleted).toBe(1);
    expect((await (await del('')).json()).data.deleted).toBe(1);
  });
});
