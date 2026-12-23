import { describe, it, expect, vi } from 'vitest';

const bound = vi.hoisted(() => ({ roots: { gtai: null, pof: 'C:/pof-ue' } as Record<string, string | null> }));
vi.mock('@/lib/games/ueBinding', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/games/ueBinding')>()),
  ueRootForGame: (id: string) => bound.roots[id] ?? null,
}));
vi.mock('@/lib/catalog/acceptance/staticVerify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/catalog/acceptance/staticVerify')>()),
  entityGameFor: (_c: string, e: string) => (e.startsWith('gtai-') ? 'gtai' : 'pof'),
}));

import { defaultPackagingVerifyDeps, packagingFsForEntity } from '@/lib/catalog/acceptance/packagingVerify';
import { realArtifactIO } from '@/lib/catalog/acceptance/regrade';
import { aggregatePackaging } from '@/lib/catalog/acceptance/packagingGrade';
import { packageLedger } from '@/lib/catalog/packaging/packageLedger';
import type { PackagingFsDeps } from '@/lib/catalog/packaging/packageArtifacts';

// PoF's Unreal project holds BP_Guard. Whether another game has one is a question about that game's project.
const onDisk = new Set(['C:/pof-ue/Content/Chars/BP_Guard.uasset']);
const fs: PackagingFsDeps = {
  exists: (p) => onDisk.has(p),
  readFile: () => Buffer.from('x'),
  writeFile: () => {},
  mkdir: () => {},
  packagesRoot: 'generated/packages',
  now: () => '2026-12-23T00:00:00.000Z',
  ueRoot: () => 'C:/pof-ue',
};
const siblings = [{ step: 'Blueprint', data: {}, ueAssets: ['/Game/Chars/BP_Guard'] }];
const build = (entityId: string, extra: unknown[] = []) =>
  defaultPackagingVerifyDeps(fs, realArtifactIO).build('bestiary', entityId, [...siblings, ...extra] as never);
const declared = (entityId: string) => build(entityId).ueDeclarations[0];

describe('a package looks its engine files up in the project of its own game', () => {
  it('a game without an Unreal project leaves them unchecked, not found in PoF’s', () => {
    expect(declared('gtai-cop')).toEqual({ path: '/Game/Chars/BP_Guard', realized: null });
  });

  it('a game with one is looked up there', () => {
    bound.roots.gtai = 'D:/other-ue';
    expect(declared('gtai-cop')).toMatchObject({ realized: false, diskPath: 'D:/other-ue/Content/Chars/BP_Guard.uasset' });
    bound.roots.gtai = null;
  });

  it('a real file beside them does not carry a package whose engine files cannot be looked up', () => {
    onDisk.add('generated/cop.png');
    const manifest = build('gtai-cop', [{ step: 'Concept', data: { art: 'generated/cop.png' }, ueAssets: [] }]);
    expect(manifest.files).toHaveLength(1);
    const verdict = aggregatePackaging(manifest, 'UE Packaging');
    expect(verdict.status).toBe('deferred');
    expect(verdict.reason).toContain('cannot be looked up: game gtai runs on Godot');
    expect(packageLedger(manifest, [], []).state).toBe('blocked');
  });

  it('a PoF entity keeps the deps it was given, a preview’s included', () => {
    expect(declared('grunt')).toMatchObject({ realized: true });
    expect(packagingFsForEntity(fs, 'bestiary', 'grunt')).toBe(fs);
  });
});
