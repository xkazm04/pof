import { describe, expect, it, vi } from 'vitest';
import { readProduction } from '@/lib/games/blueprint/server/production';
import { filtersOf, measure, productionSchema, records } from '@/lib/games/blueprint/production';
import { seededEntities } from '@/lib/catalog/seed';
import { stepsFor } from '@/lib/status/statusReads';
import { listAllArtifacts, type PipelineArtifact } from '@/lib/pipeline-artifacts-db';

vi.mock('@/lib/pipeline-artifacts-db', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/pipeline-artifacts-db')>(), listAllArtifacts: vi.fn(),
}));

describe('Blueprint evidence', () => {
  const example = seededEntities('characters')[0];
  const check: PipelineArtifact = {
    catalogId: 'characters', entityId: example.id, step: stepsFor('characters')[0].label,
    data: {}, ueAssets: [], status: 'deferred', tier: 'L2',
  };

  it('requires both catalog and entity and counts off-ladder evidence separately', () => {
    vi.mocked(listAllArtifacts).mockReturnValue([check, { ...check, step: 'Historical' },
      { ...check, catalogId: 'vfx' }, { ...check, entityId: 'missing-seed' }]);
    const { pof, gtai, unknown } = productionSchema.parse(readProduction());
    expect(unknown.gates.map(r => r.catalog)).toEqual(['vfx', 'characters']);
    expect(unknown.gates[1].facts.Ladder).toBe('Current');
    expect(pof.gates).toHaveLength(2);
    expect(gtai.gates).toHaveLength(0);
    expect(filtersOf(pof.gates[1], 'gates')).toEqual(['deferred', 'L2', 'outside']);
    expect(measure(pof, 'steps').produced).toBe(1);
    expect(measure(pof, 'entities').produced).toBe(1);
    expect(measure({ ...pof, entities: pof.entities.map(e => ({ ...e, state: 'planned' })) }, 'entities').total)
      .toBe(pof.entities.length);
    expect(measure(pof, 'pipelines').produced).toBe(1);
    expect(pof.steps.filter(r => r.state !== 'unmeasured').map(r => r.state)).toEqual(['waiting']);
    expect(gtai.steps.every(r => r.state === 'unmeasured' && !r.level)).toBe(true);
    expect(gtai.features).toEqual([]);
  });

  it('keeps target absence distinct from output and shares underlying record sets', () => {
    vi.mocked(listAllArtifacts).mockReturnValue([]);
    const p = readProduction().gtai;
    expect(p.target).toBeNull();
    expect(p.pipelines.some(r => r.state === 'planned' && r.facts.Readiness === 'not built')).toBe(true);
    expect(measure(p, 'pipelines').total).toBe(p.pipelines.filter(r => r.state === 'unproduced').length);
    expect(records(p, 'lifecycle')).toBe(p.entities);
    expect(records(p, 'readiness')).toBe(p.steps);
  });

  it('propagates read failures rather than publishing an empty project', () => {
    vi.mocked(listAllArtifacts).mockImplementation(() => { throw new Error('offline'); });
    expect(readProduction).toThrow('offline');
  });
});
