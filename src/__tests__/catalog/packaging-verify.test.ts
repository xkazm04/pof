import { describe, it, expect, vi } from 'vitest';
import {
  aggregatePackaging,
  verifyPackagingAll,
  isPackagingStep,
  combinePackagingVerdict,
  type PackagingVerifyDeps,
} from '@/lib/catalog/acceptance/packagingVerify';
import type { PackageManifest } from '@/lib/catalog/packaging/packageArtifacts';
import type { AcceptanceResult } from '@/lib/catalog/acceptance/types';

const manifest = (over: Partial<PackageManifest>): PackageManifest => ({
  catalogId: 'items',
  entityId: 'rusted-blade',
  packagedAt: 't',
  files: [],
  missing: [],
  ueDeclarations: [],
  ...over,
});

const file = { name: 'a.glb', sourceStep: '3D Model', origin: 'referenced' as const, path: 'generated/a.glb', bytes: 10, sha1: 'x' };
const realized = (path: string) => ({ path, realized: true as const, diskPath: `C:/UE/Content${path.replace('/Game', '')}.uasset` });
const unrealized = (path: string) => ({ path, realized: false as const, diskPath: `C:/UE/Content${path.replace('/Game', '')}.uasset` });
const unchecked = (path: string) => ({ path, realized: null });

describe('aggregatePackaging', () => {
  it('staged files + all checked declarations realized → L2 pass naming both', () => {
    const r = aggregatePackaging(
      manifest({ files: [file, { ...file, name: 'b.jpg' }], ueDeclarations: [realized('/Game/A'), realized('/Game/B')] }),
      'UE Packaging',
    );
    expect(r).toMatchObject({ tier: 'L2', status: 'pass' });
    expect(r.detail).toMatch(/2 real files/i);
    expect(r.detail).toMatch(/2\/2 UE declarations realized/i);
  });

  it('unrealized declarations defer the step even when all files staged (Tier 2 truth)', () => {
    const r = aggregatePackaging(
      manifest({ files: [file], ueDeclarations: [realized('/Game/A'), unrealized('/Game/Items/MI_Ghost')] }),
      'UE Packaging',
    );
    expect(r.status).toBe('deferred');
    expect(r.reason).toContain('/Game/Items/MI_Ghost');
  });

  it('declarations nobody could look up (no UE root) defer the step, whatever files are staged', () => {
    const r = aggregatePackaging(manifest({ files: [file], ueDeclarations: [unchecked('/Game/A')] }), 'UE Packaging');
    expect(r.status).toBe('deferred');
    expect(r.detail).toMatch(/unchecked/i);
    expect(r.reason).toMatch(/1 UE declaration.*cannot be looked up: no Unreal project folder/);
  });

  it('missing references → deferred with the missing paths as the reason (never fail)', () => {
    const r = aggregatePackaging(
      manifest({ files: [file], missing: [{ path: 'generated/missing.wav', sourceStep: 'Audio', reason: 'referenced file not found on disk' }] }),
      'UE Packaging',
    );
    expect(r.status).toBe('deferred');
    expect(r.reason).toContain('generated/missing.wav');
  });

  it('no files but every declaration realized on disk → pass (the UE-side package exists)', () => {
    const r = aggregatePackaging(manifest({ ueDeclarations: [realized('/Game/A'), realized('/Game/B')] }), 'UE Packaging');
    expect(r.status).toBe('pass');
    expect(r.detail).toMatch(/2\/2 UE declarations realized/i);
  });

  it('nothing collectible + unchecked declarations → deferred "declarations only"', () => {
    const r = aggregatePackaging(manifest({ ueDeclarations: [unchecked('/Game/A'), unchecked('/Game/B')] }), 'UE Packaging');
    expect(r.status).toBe('deferred');
    expect(r.reason).toMatch(/no packageable file outputs/i);
    expect(r.reason).toMatch(/2 UE asset declaration/);
  });
});

describe('siblingsForPackaging', () => {
  it('keeps sibling data, but includes the packaging artifact declarations-only (its ueAssets ARE its claim)', async () => {
    const { siblingsForPackaging } = await import('@/lib/catalog/acceptance/packagingVerify');
    const siblings = siblingsForPackaging(
      [
        { step: '3D Mesh', data: { mesh: 'generated/a.glb' }, ueAssets: ['/Game/Items/SM_A'] },
        { step: 'UE Packaging', data: { assets: ['hand', 'typed'] }, ueAssets: ['/Game/Data/Items/DA_A'] },
      ],
      'UE Packaging',
    );
    expect(siblings).toEqual([
      { step: '3D Mesh', data: { mesh: 'generated/a.glb' }, ueAssets: ['/Game/Items/SM_A'] },
      { step: 'UE Packaging', data: {}, ueAssets: ['/Game/Data/Items/DA_A'] },
    ]);
  });
});

describe('isPackagingStep', () => {
  it('matches the explicit flag and the UE Packaging label fallback', () => {
    expect(isPackagingStep({ packaging: true, label: 'Bundle' })).toBe(true);
    expect(isPackagingStep({ label: 'UE Packaging' })).toBe(true);
    expect(isPackagingStep({ label: 'Economy' })).toBe(false);
  });
});

describe('verifyPackagingAll', () => {
  const mkDeps = (): PackagingVerifyDeps & { upserts: unknown[] } => {
    const upserts: unknown[] = [];
    return {
      upserts,
      listArtifacts: () => [
        { catalogId: 'items', entityId: 'rusted-blade', step: 'UE Packaging', status: 'pass' },
        { catalogId: 'items', entityId: 'rusted-blade', step: 'Economy', status: 'pass' },
      ],
      isPackaging: (catalogId, step) => step === 'UE Packaging',
      getSiblings: vi.fn(() => [{ step: '3D Model', data: { meshPath: 'generated/a.glb' }, ueAssets: [] }]),
      build: vi.fn(() => manifest({ missing: [{ path: 'generated/a.glb', sourceStep: '3D Model', reason: 'referenced file not found on disk' }] })),
      upsertStatus: (catalogId, entityId, step, res) => { upserts.push({ catalogId, entityId, step, res }); },
    };
  };

  it('rebuilds the package for packaging steps only and writes changed verdicts back', () => {
    const deps = mkDeps();
    const summary = verifyPackagingAll({}, deps, { apply: true });
    expect(summary.verified).toBe(1); // Economy skipped
    expect(summary.skipped).toBe(1);
    expect(summary.deferred).toBe(1);
    expect(summary.changed).toBe(1); // pass -> deferred
    expect(deps.upserts).toHaveLength(1);
    expect(summary.results[0]).toMatchObject({ step: 'UE Packaging', from: 'pass', to: 'deferred', changed: true });
  });

  it('dry-run reports the would-be verdicts without writing', () => {
    const deps = mkDeps();
    const summary = verifyPackagingAll({}, deps, { apply: false });
    expect(summary.changed).toBe(0);
    expect(deps.upserts).toHaveLength(0);
    expect(summary.results[0].to).toBe('deferred');
  });
});

describe('combinePackagingVerdict — one writer, both halves', () => {
  const pkgPass: AcceptanceResult = { label: 'UE Packaging', tier: 'L2', status: 'pass', detail: '3/3 UE declarations realized on disk' };
  const pkgDefer: AcceptanceResult = { label: 'UE Packaging', tier: 'L2', status: 'deferred', detail: '0/6 realized', reason: '6 UE declaration(s) not realized in Content/: /Game/X' };
  const statPass: AcceptanceResult = { label: 'UE Packaging', tier: 'L2', status: 'pass', detail: '1/1 UE static checks present' };
  const statDefer: AcceptanceResult = { label: 'UE Packaging', tier: 'L2', status: 'deferred', detail: '0/1', reason: 'FARPGRow not found in UE Source' };

  it('a static pass cannot launder unrealized declarations (the bestiary-melee-grunt case)', () => {
    const r = combinePackagingVerdict(pkgDefer, statPass);
    expect(r.status).toBe('deferred');
    expect(r.reason).toContain('/Game/X');
  });

  it('a realized package cannot launder a missing C++ symbol', () => {
    const r = combinePackagingVerdict(pkgPass, statDefer);
    expect(r.status).toBe('deferred');
    expect(r.reason).toContain('FARPGRow');
  });

  it('passes only when both halves pass, naming both', () => {
    const r = combinePackagingVerdict(pkgPass, statPass);
    expect(r.status).toBe('pass');
    expect(r.reason).toBeUndefined();
    expect(r.detail).toMatch(/realized.*static checks/);
  });

  it('no static checks declared → the package verdict alone', () => {
    expect(combinePackagingVerdict(pkgDefer, null)).toBe(pkgDefer);
  });

  it('verifyPackagingAll writes the combined verdict and counts a static fail as failed', () => {
    const upserts: AcceptanceResult[] = [];
    const s = verifyPackagingAll({}, {
      listArtifacts: () => [{ catalogId: 'items', entityId: 'e', step: 'UE Packaging', status: 'pass' }],
      isPackaging: () => true,
      getSiblings: () => [],
      build: () => manifest({ ueDeclarations: [realized('/Game/A')] }),
      upsertStatus: (_c, _e, _s, res) => { upserts.push(res); },
      getStaticVerdict: () => ({ label: 'UE Packaging', tier: 'L2', status: 'fail', detail: '0/1', reason: 'check threw' }),
    });
    expect(s).toMatchObject({ failed: 1, passed: 0, deferred: 0, changed: 1 });
    expect(upserts[0].status).toBe('fail');
  });
});

describe('verifyPackagingAll — the content checker holds a packaging row too', () => {
  const sweep = (row: string, content: AcceptanceResult) => {
    const upsertStatus = vi.fn();
    const s = verifyPackagingAll({}, {
      listArtifacts: () => [{ catalogId: 'items', entityId: 'rusted-blade', step: 'UE Packaging', status: row }],
      isPackaging: () => true,
      getSiblings: () => [],
      build: () => manifest({ files: [file] }),
      upsertStatus,
      getStaticVerdict: () => null,
      getContentVerdict: () => content,
    });
    return { s, upsertStatus, written: upsertStatus.mock.calls[0]?.[3] as AcceptanceResult | undefined };
  };

  it('a TEMPLATE hold is not overwritten by a staged file: stays pending, marker leading, nothing written', () => {
    const { s, upsertStatus } = sweep('pending', {
      label: 'UE Packaging', tier: 'L0', status: 'pending', detail: 'stub',
      reason: 'TEMPLATE: items-exemplar template, not produced for this entity — re-produce it',
    });
    expect(s.results[0].to).toBe('pending');
    expect(s.results[0].reason?.startsWith('TEMPLATE:')).toBe(true);
    expect(upsertStatus).not.toHaveBeenCalled();
  });

  it('a failing content checker outranks a package pass', () => {
    const { written } = sweep('pass', { label: 'UE Packaging', tier: 'L1', status: 'fail', detail: 'contract', reason: 'wiringContract.grantedBy is a placeholder' });
    expect(written?.status).toBe('fail');
  });
});
