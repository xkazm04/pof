/**
 * Whole-catalog lifecycle sync persists the views it already derived. It used to derive every
 * entity again, one catalog walk per entity.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-lifecycle-catalog-sync-${process.pid}.db`;
});
const { reads } = vi.hoisted(() => ({ reads: { artifacts: 0 } }));
vi.mock('@/lib/pipeline-artifacts-db', async (orig) => {
  const real = await orig<typeof import('@/lib/pipeline-artifacts-db')>();
  return { ...real, listArtifacts: (...a: Parameters<typeof real.listArtifacts>) => { reads.artifacts++; return real.listArtifacts(...a); } };
});

import { syncCatalogLifecycle, syncEntityLifecycle } from '@/lib/catalog/headless';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { seededEntities } from '@/lib/catalog/seed';
import { getLifecycle } from '@/lib/catalog-db';
import { upsertArtifact } from '@/lib/pipeline-artifacts-db';

const CAT = 'bestiary';

describe('syncCatalogLifecycle', () => {
  beforeEach(() => { reads.artifacts = 0; });

  it('reads the artifacts a fixed number of times, whatever the entity count', () => {
    const count = seededEntities(CAT).length;
    expect(count).toBeGreaterThan(5);
    expect(syncCatalogLifecycle(CAT)).toHaveLength(count);
    expect(reads.artifacts).toBeLessThanOrEqual(2);
  });

  it('writes what the per-entity sync writes', () => {
    const id = seededEntities(CAT)[0].id;
    const step = getCatalogPipeline(CAT)!.steps[0].label;
    upsertArtifact({ catalogId: CAT, entityId: id, step, data: { a: 1 }, ueAssets: ['/Game/A'], status: 'pass', tier: 'L0' });
    const whole = syncCatalogLifecycle(CAT).find((r) => r.record.entityId === id)!;
    const one = syncEntityLifecycle(CAT, id);
    expect(getLifecycle(CAT, id)?.ueAssets).toEqual(['/Game/A']);
    expect(whole.derived.lifecycle).toBe(one.derived.lifecycle);
    expect(whole.changed).toBe(true);
    expect(one.changed).toBe(false);
  });
});
