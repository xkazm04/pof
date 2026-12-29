import { expect, it } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { FloorL2Schema } from '@/lib/floor/types';
import { putStep, storeRecords } from '@/__tests__/lib/floor/read/recordRows';

storeRecords();

it('does not report a conflict with normal enemy loot when only magic enemy loot was recorded', () => {
  putStep('loot-tables', 'lt-MeleeGrunt', 'Drop Generation', {
    dropGen: {
      dropCount: {
        magic_source: { dropChance: 0.8, avgItemsPerKill: 0.8, countOnDrop: 1 },
      },
    },
  });

  const game = floorGame('pof', { root: null });
  if (!game.ok) throw new Error(game.error.error);
  const { item } = FloorL2Schema.parse(buildL2Page(game.data, 'table', 'lt-MeleeGrunt'));
  if (item.kind !== 'table' || item.sheet.type !== 'loot') throw new Error('Expected the loot table page');

  expect(item.sheet.base.dropChance).toBe(30);
  expect(item.sheet.sources).toContainEqual(expect.objectContaining({ name: expect.stringMatching(/magic/i), dropChance: 80 }));
  expect(item.conflicts ?? []).toHaveLength(0);
});
