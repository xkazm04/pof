/**
 * DELETE /api/pipeline-artifacts takes the drain lease for the entity it resets, as the revision
 * restore does. A drain in flight writes its verdict back when the gate returns; with the row
 * deleted underneath it, that write brought the step back as a verdict on an empty artifact.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-delete-lease-${process.pid}.db`;
});

import { DELETE } from '@/app/api/pipeline-artifacts/route';
import { getArtifact, upsertArtifact } from '@/lib/pipeline-artifacts-db';
import { __resetLeases, acquireLeases, getLeaseState, releaseLeases } from '@/lib/test-gate-runner/drain-lease';

const CAT = 'delete-lease-test';
const del = () => DELETE(new NextRequest(`http://localhost/api/pipeline-artifacts?catalogId=${CAT}&entityId=e1`, { method: 'DELETE' }));

beforeEach(() => {
  __resetLeases();
  upsertArtifact({ catalogId: CAT, entityId: 'e1', step: 'Alpha', data: { v: 1 }, ueAssets: [], status: 'deferred', tier: 'L3' });
});

describe('DELETE /api/pipeline-artifacts and an in-flight drain', () => {
  it.each([[`${CAT}|e1`], [`${CAT}|*`], ['*|*']])('answers 409 while %s is held and deletes nothing', async (key) => {
    expect(acquireLeases([key]).ok).toBe(true);
    const res = await del();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/drain in flight/);
    expect(getArtifact(CAT, 'e1', 'Alpha')).not.toBeNull();
    releaseLeases([key]);
  });

  it('deletes and releases its own lease when nothing is draining', async () => {
    expect((await del()).status).toBe(200);
    expect(getArtifact(CAT, 'e1', 'Alpha')).toBeNull();
    expect(getLeaseState().held).toBe(false);
  });
});
