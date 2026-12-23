// Promotion writes the operator's catalogs, so what it did not write must be said, and said truly.
import { describe, it, expect } from 'vitest';
import { promoteWrappers, refuseUnmatched } from '@/lib/catalog/reference/promote';
import type { ReferenceWrapper } from '@/lib/catalog/reference/wrapper';

const wrap = (id: string, canonProfile: string, row = 1): ReferenceWrapper => ({
  wrapperId: `t:${id}@${row}`, sourceId: 't', file: 'a.tsv', technique: 'tsv', key: id, keyKind: 'column', raw: {}, rawHash: 'h',
  catalogId: 'items', mappingVersion: 'v',
  entity: {
    id, name: id, lifecycle: 'planned', data: {},
    provenance: { sourceId: 't', title: 'T', file: 'a.tsv', row: id, licenceNote: 'n', ingestedAt: 't0', canonProfile },
  } as unknown as ReferenceWrapper['entity'],
});

describe('promoteWrappers', () => {
  it('refuses an entity whose game has no registered canon profile: every prompt of it would throw', () => {
    const written: string[] = [];
    const r = promoteWrappers([wrap('b-1', 'botw'), wrap('d1-1', 'diablo1')], (rec) => written.push(rec.entityId));
    expect(written).toEqual(['d1-1']);
    expect(r.refused).toHaveLength(1);
    expect(r.refused[0]).toMatchObject({ entityId: 'b-1' });
    expect(r.refused[0].reason).toContain('"botw"');
  });

  it('says the first row was promoted only when it was', () => {
    const r = promoteWrappers([wrap('twin', 'botw', 1), wrap('twin', 'botw', 2)], () => {});
    expect(r.promoted).toEqual([]);
    expect(r.refused.map((x) => /first row was promoted/.test(x.reason))).toEqual([false, false]);

    const ok = promoteWrappers([wrap('twin', 'pof', 1), wrap('twin', 'pof', 2)], () => {});
    expect(ok.promoted).toEqual(['twin']);
    expect(ok.refused[0].reason).toContain('first row was promoted');
  });

  it('names a requested id that no wrapped row projects to, and only that one', () => {
    const pool = [wrap('a', 'pof'), wrap('b', 'pof')];
    const r = promoteWrappers([pool[0]], () => {});
    refuseUnmatched(r, ['a', 'b', 'typo'], pool);
    expect(r.refused).toEqual([{ entityId: 'typo', reason: expect.stringContaining('no wrapped row') }]);
    refuseUnmatched(r, undefined, pool);
    expect(r.refused).toHaveLength(1);
  });
});
