import { expect, it } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { FloorL2Schema } from '@/lib/floor/types';
import { putStep, storeRecords } from '@/__tests__/lib/floor/read/recordRows';

storeRecords();

function lootPage(dropCount: object) {
  putStep('loot-tables', 'lt-MeleeGrunt', 'Drop Generation', { dropGen: { dropCount } });
  const game = floorGame('pof', { root: null });
  if (!game.ok) throw new Error(game.error.error);
  const { item } = FloorL2Schema.parse(buildL2Page(game.data, 'table', 'lt-MeleeGrunt'));
  if (item.kind !== 'table' || item.sheet.type !== 'loot') throw new Error('Expected the loot table page');
  return { sheet: item.sheet, conflicts: item.conflicts ?? [] };
}

it('keeps source rates absent when none were recorded', () => {
  const { sheet, conflicts } = lootPage({});
  expect(sheet.base.dropChance).toBe(30);
  expect(sheet.sources).toBeUndefined();
  expect(conflicts).toEqual([]);
});

it('displays the magic enemy rate without treating it as a normal enemy fact', () => {
  const { sheet, conflicts } = lootPage({
    magic_source: { dropChance: 0.8, avgItemsPerKill: 0.8, countOnDrop: 1 },
  });
  expect(sheet.base.dropChance).toBe(30);
  expect(sheet.sources).toEqual([{ name: 'Magic enemy', dropChance: 80, perKill: 0.8, count: '1' }]);
  expect(conflicts).toEqual([]);
});

it.each([0, 0.3, 0.6])('compares the catalog with the normal enemy chance %s across ranks', (chance) => {
  const { sheet, conflicts } = lootPage({
    normal_source: { dropChance: chance, avgItemsPerKill: chance },
    magic_source: { dropChance: 0.8, avgItemsPerKill: 0.8 },
    rare_source: { dropChance: 1, avgItemsPerKill: 1 },
  });
  expect(sheet.sources?.map(({ name, dropChance }) => [name, dropChance])).toEqual([
    ['Normal enemy', chance * 100], ['Magic enemy', 80], ['Rare enemy', 100],
  ]);
  expect(conflicts).toEqual(chance === 0.3 ? [] : [
    expect.stringContaining(`says ${chance * 100}% for a normal enemy`),
  ]);
});

it('compares a recorded normal enemy chance even when items per kill is absent', () => {
  const { conflicts } = lootPage({ normal_source: { dropChance: 0.6 } });
  expect(conflicts).toEqual([expect.stringContaining('says 60% for a normal enemy')]);
});
