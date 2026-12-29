import { expect, it } from 'vitest';
import { getDb } from '@/lib/db';
import { buildL2Page } from '@/lib/floor/read/l2';
import type { FloorGame } from '@/lib/floor/read/game';
import { builtInGame } from '@/lib/games/registry';
import type { RecordLink } from '@/lib/records/types';
import { putRecord, storeRecords } from '@/__tests__/lib/floor/read/recordRows';

storeRecords();

it('returns a connection to a pipeline record named in another pipeline record’s row', () => {
  const propId = 'fault-harbor-lantern';
  const materialId = 'fault-weathered-brass';
  const prop = {
    id: propId,
    name: 'Harbor lantern',
    links: [{ catalogId: 'materials', entityId: materialId, role: 'uses' }] satisfies RecordLink[],
  };
  putRecord('props', prop);
  putRecord('materials', { id: materialId, name: 'Weathered brass' });
  const def = builtInGame('pof');
  if (!def) throw new Error('Missing built-in Poof game');
  const game: FloorGame = {
    id: 'pof', def, root: null, snapshot: null, now: new Date(), db: getDb(), dataIds: ['pof'],
  };

  expect(buildL2Page(game, 'pipeline', materialId)?.item.title).toBe('Weathered brass');
  const page = buildL2Page(game, 'pipeline', propId);
  expect(page?.item.title).toBe('Harbor lantern');
  expect(page?.item).toMatchObject({
    links: expect.arrayContaining([expect.objectContaining({ kind: 'pipeline', key: materialId })]),
  });
});
