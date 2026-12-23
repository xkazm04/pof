import { describe, it, expect, vi } from 'vitest';
import '@/lib/catalog/pipelines/registry.generated';
import { verifyStaticAll } from '@/lib/catalog/acceptance/staticVerify';
import { verifyPackagingAll } from '@/lib/catalog/acceptance/packagingVerify';
import { createArtifactStage } from '@/lib/catalog/acceptance/settlePlan';
import { runtimeDeferred } from '@/lib/catalog/acceptance/deferred';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { parseTestName } from '@/lib/test-gate-runner/parse';
import type { AcceptanceResult } from '@/lib/catalog/acceptance/types';
import type { PackageManifest } from '@/lib/catalog/packaging/packageArtifacts';

// A step may declare BOTH static checks (is the class in the headers?) and a runtime gate (does the
// test pass in Unreal?). The header check used to write its own word over the gate's.

const present: AcceptanceResult = { label: 'x', tier: 'L2', status: 'pass', detail: '1/1 UE static checks present' };
const absent: AcceptanceResult = { label: 'x', tier: 'L2', status: 'deferred', detail: 'absent', reason: 'UFoo not found in UE Source' };
const broken: AcceptanceResult = { label: 'x', tier: 'L2', status: 'fail', detail: 'lint failed', reason: 'lint: 3 errors' };
const gate = runtimeDeferred('VSItemsDefinitionsTest', 'Item loads')();

function sweep(stored: { status: string; tier?: string; reason?: string }, check: AcceptanceResult) {
  const upsertStatus = vi.fn();
  const s = verifyStaticAll({}, {
    resolveUeRoot: () => 'C:/ue',
    listArtifacts: () => [{ catalogId: 'items', entityId: 'e', step: 'Test Gate', ...stored }],
    getStaticChecks: () => [() => check],
    getContentVerdict: () => gate,
    upsertStatus,
  });
  return { row: s.results[0], written: upsertStatus.mock.calls[0]?.[3] as AcceptanceResult | undefined };
}

describe('the static sweep and a step with a runtime gate', () => {
  it('the case is real: items/Test Gate declares static checks and defers to an Unreal test', () => {
    const spec = getCatalogPipeline('items')!.steps.find((s) => s.label === 'Test Gate')!;
    expect(spec.staticChecks).toBeTypeOf('function');
  });

  it('a class in the headers does not pass a gate that never ran', () => {
    const { row, written } = sweep({ status: 'deferred', tier: 'L3', reason: gate.reason }, present);
    expect(row.to).toBe('deferred');
    expect(written).toBeUndefined();
  });

  it('a class in the headers does not turn a failed Unreal test into a pass', () => {
    const { row, written } = sweep({ status: 'fail', tier: 'L3', reason: 'VSItemsDefinitionsTest: failed' }, present);
    expect(row.to).toBe('fail');
    expect(written).toBeUndefined();
  });

  it('a missing class does not undo an Unreal test that passed', () => {
    expect(sweep({ status: 'pass', tier: 'L3' }, absent).row.to).toBe('pass');
  });

  it('a stored L2 pass, written by an earlier sweep, goes back to waiting for its gate', () => {
    const { written } = sweep({ status: 'pass', tier: 'L2' }, present);
    expect(written).toMatchObject({ status: 'deferred', tier: 'L3' });
    expect(parseTestName(written!.reason)).toBe('VSItemsDefinitionsTest');
  });

  it('a deferral that lost its test name gets it back, beside what the headers miss', () => {
    const { written } = sweep({ status: 'deferred', tier: 'L2', reason: absent.reason }, absent);
    expect(written).toMatchObject({ status: 'deferred', tier: 'L3' });
    expect(written!.reason).toContain('UFoo not found');
    expect(parseTestName(written!.reason)).toBe('VSItemsDefinitionsTest');
  });

  it('a check that fails still condemns the step', () => {
    expect(sweep({ status: 'pass', tier: 'L3' }, broken).row.to).toBe('fail');
    expect(sweep({ status: 'deferred', tier: 'L3' }, broken).row.to).toBe('fail');
  });
});

describe('the packaging sweep follows the same rule', () => {
  it('staged files do not pass a gate that never ran', () => {
    const manifest: PackageManifest = { catalogId: 'c', entityId: 'e', packagedAt: 't', files: [{ name: 'a.png', sourceStep: 'x', origin: 'referenced', path: 'a.png', bytes: 1, sha1: 'h' }], missing: [], ueDeclarations: [] };
    const s = verifyPackagingAll({}, {
      listArtifacts: () => [{ catalogId: 'c', entityId: 'e', step: 's', status: 'deferred', tier: 'L3' }],
      isPackaging: () => true, getSiblings: () => [], build: () => manifest, upsertStatus: () => {}, getContentVerdict: () => gate,
    });
    expect(s.results[0].to).toBe('deferred');
  });
});

describe('the settle preview', () => {
  it('a staged verdict replaces the stored tier and reason, not only the status', () => {
    const stage = createArtifactStage();
    stage.save('c', 'e', 's', { status: 'pass', tier: 'L1' });
    const [row] = stage.overlay([{ catalogId: 'c', entityId: 'e', step: 's', status: 'fail', tier: 'L3', reason: 'old' }]);
    expect(row).toMatchObject({ status: 'pass', tier: 'L1' });
    expect(row.reason).toBeUndefined();
  });
});
