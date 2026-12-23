/**
 * An entity with nothing produced is counted against ITS canon profile's step list. It was counted
 * against PoF's, so an unproduced Diablo entity showed a total it could never reach (or overshoot).
 */
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-lifecycle-profile-${process.pid}.db`;
});

import { deriveCatalogLifecycle } from '@/lib/catalog/headless';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { bespokeStepLabels } from '@/lib/catalog/acceptance/stepGradability';
import { stepsForProfile } from '@/lib/catalog/stepScope';
import { upsertEntity } from '@/lib/catalog-db';

const CAT = 'bestiary';

describe('deriveCatalogLifecycle: an unproduced entity of another canon profile', () => {
  it('counts its own profile steps', () => {
    upsertEntity({
      catalogId: CAT, entityId: 'd1-unproduced', source: 'user',
      entity: {
        id: 'd1-unproduced', catalogId: CAT, name: 'D1', categoryPath: [], tags: [], lifecycle: 'planned',
        provenance: { kind: 'authored', canonProfile: 'diablo1', authoredVia: 'user', authoredAt: '2026-12-01T00:00:00.000Z' },
      },
    });
    const total = (profile: string) => new Set([...stepsForProfile(getCatalogPipeline(CAT)!, profile).map((s) => s.label), ...bespokeStepLabels(CAT)]).size;
    expect(total('diablo1')).not.toBe(total('pof'));
    expect(deriveCatalogLifecycle(CAT, 'd1-unproduced')[0].evidence.totalSteps).toBe(total('diablo1'));
    expect(deriveCatalogLifecycle(CAT).find((v) => v.entityId === 'd1-unproduced')?.evidence.totalSteps).toBe(total('diablo1'));
  });
});
