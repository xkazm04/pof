/**
 * DELETE /api/pipeline-artifacts (the lab's Reset) removes the evidence a lifecycle stands on, so
 * it re-derives the lifecycle like every other artifact write. It used to leave the cached
 * `verified` row and its `lastVerifiedAt` behind, and `listEntitySummaries` serves that row for an
 * entity with no artifacts: a reset entity kept reading as runtime-proven.
 */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-delete-lifecycle-${process.pid}.db`;
});

import { DELETE } from '@/app/api/pipeline-artifacts/route';
import { listEntitySummaries, syncEntityLifecycle } from '@/lib/catalog/headless';
import { canonProfileOf } from '@/lib/catalog/canon/profiles';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { stepsForProfile } from '@/lib/catalog/stepScope';
import { seededEntities } from '@/lib/catalog/seed';
import { getLifecycle } from '@/lib/catalog-db';
import { upsertArtifact } from '@/lib/pipeline-artifacts-db';

const CAT = 'bestiary';
const [first, second] = seededEntities(CAT);

function verify(entityId: string) {
  const entity = seededEntities(CAT).find((e) => e.id === entityId);
  for (const s of stepsForProfile(getCatalogPipeline(CAT)!, canonProfileOf(entity))) {
    upsertArtifact({ catalogId: CAT, entityId, step: s.label, data: { ok: true }, ueAssets: [], status: 'pass', tier: 'L3' });
  }
  syncEntityLifecycle(CAT, entityId);
  expect(getLifecycle(CAT, entityId)?.lifecycle).toBe('verified');
}
const del = (qs: string) => DELETE(new NextRequest(`http://localhost/api/pipeline-artifacts?${qs}`, { method: 'DELETE' }));

describe('DELETE /api/pipeline-artifacts re-derives the lifecycle', () => {
  it('a reset entity is planned again, with no verified date', async () => {
    verify(first.id);
    expect((await del(`catalogId=${CAT}&entityId=${first.id}`)).status).toBe(200);
    const row = getLifecycle(CAT, first.id);
    expect(row?.lifecycle).toBe('planned');
    expect(row?.lastVerifiedAt).toBeUndefined();
    const summary = listEntitySummaries(CAT).find((e) => e.id === first.id);
    expect(summary?.lifecycle).toBe('planned');
    expect(summary?.lastTestResult).toBeUndefined();
  });

  it('resetting one step takes the entity off verified', async () => {
    verify(second.id);
    const step = getCatalogPipeline(CAT)!.steps[0].label;
    await del(`catalogId=${CAT}&entityId=${second.id}&step=${encodeURIComponent(step)}`);
    expect(getLifecycle(CAT, second.id)?.lifecycle).toBe('scaffolded');
  });

  it('a delete that removed nothing writes no lifecycle row', async () => {
    await del(`catalogId=${CAT}&entityId=never-produced`);
    expect(getLifecycle(CAT, 'never-produced')).toBeNull();
  });
});
