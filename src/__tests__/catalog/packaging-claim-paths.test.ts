// A packaging step's `ueAssets` are looked up on disk, so each name must be claimed where the step that makes it writes
// it. The claims used to be the manifest's lines under one folder: rows as files, classes as assets, and widgets and
// icons in a folder nothing writes to. A complete package could never be found.
import { describe, it, expect } from 'vitest';
import '@/lib/catalog/pipelines/registry.generated';
import { allCatalogPipelines } from '@/lib/catalog/pipeline-registry';
import { isPackagingStep } from '@/lib/catalog/acceptance/packagingStep';
import { groundPackagingClaim } from '@/lib/catalog/packaging/packagingClaim';
import { CATALOG_SECTIONS } from '@/lib/catalog/sections';
import { labIdentityOf } from '@/lib/catalog/canon/profiles';
import { readsDirection } from '@/lib/catalog/stepSpec';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';

const name = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const seeds = new Map(CATALOG_SECTIONS.map((s) => [s.catalogId, s.seed()]));

describe('groundPackagingClaim', () => {
  it('takes the declared path, drops the row and the class, and keeps a name nobody declares', () => {
    expect(groundPackagingClaim(
      ['/Game/Economy/DT_Currencies :: Gold', '/Game/Economy/WBP_Wallet', '/Game/Economy/UARPGWalletComponent', '/Game/Economy/BP_Purse',
        '/Game/Arena/AARPGCoverPoint × 4 (corner pillars)', 'ASpawnVolume :: Sector_NW', 'MI_Hub_Ground (stone instance)', '/Game/Maps/Hub.umap'],
      ['/Game/UI/HUD/WBP_Wallet', '/Game/Zones/MI_Hub_Ground', '/Game/Economy/DT_Currencies'],
    )).toEqual(['/Game/Economy/DT_Currencies', '/Game/UI/HUD/WBP_Wallet', '/Game/Economy/BP_Purse', '/Game/Zones/MI_Hub_Ground', '/Game/Maps/Hub.umap']);
  });
});

describe('every packaging step claims real asset paths', () => {
  const rows = allCatalogPipelines().flatMap((p) => {
    const seed = seeds.get(p.catalogId)?.[0];
    const step = p.steps.find(isPackagingStep);
    if (!seed || !step) return [];
    const entity = { id: seed.id, name: seed.name, lifecycle: 'planned', data: (seed as { data?: unknown }).data ?? {}, ...labIdentityOf(seed) } as LabEntity;
    const declared = p.steps.filter((s) => s !== step).flatMap((s) => s.produce(entity).ueAssets ?? []);
    return [{ catalogId: p.catalogId, step, entity, claim: step.produce(entity).ueAssets ?? [], declared }];
  });

  it('covers the fleet', () => { expect(rows.length).toBeGreaterThanOrEqual(28); });

  it('names no table row and no C++ class', () => {
    expect(rows.flatMap((r) => r.claim.filter((p) => p.includes('::') || /^[UAF]ARPG/.test(name(p))).map((p) => `${r.catalogId}: ${p}`))).toEqual([]);
  });

  it('agrees with the path a sibling step declares for the same asset', () => {
    const wrong = rows.flatMap((r) => r.claim
      .filter((p) => r.declared.some((d) => name(d) === name(p)) && !r.declared.includes(p))
      .map((p) => `${r.catalogId}: ${p}`));
    expect(wrong).toEqual([]);
  });

  it('follows the id and name only, so a template stub is still told apart', () => {
    for (const r of rows) expect(r.step.produce({ ...r.entity, data: {} }).ueAssets, r.catalogId).toEqual(r.claim);
  });

  it('still tells which packaging bodies read the operator direction', () => {
    expect(rows.filter((r) => readsDirection(r.step)).map((r) => r.catalogId)).toEqual(['affixes']);
  });
});
