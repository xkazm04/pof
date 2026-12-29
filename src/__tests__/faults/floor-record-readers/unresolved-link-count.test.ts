import { expect, it } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { setRecords } from '@/lib/floor/read/recordsAnswer';
import { FloorL2Schema } from '@/lib/floor/types';

it('reports how many unresolved links are left off an own record page', () => {
  const links = Array.from({ length: 41 }, (_, i) => ({
    collection: 'landmarks',
    id: `landmark-${i + 1}`,
  }));
  const saved = setRecords('pof', {
    collection: 'expeditions',
    label: 'Expeditions',
    by: 'cartographer',
    records: [{ id: 'north-pass', name: 'North Pass', links }],
  }, { places: { gameRoot: null } });
  if (!saved.ok) throw new Error(JSON.stringify(saved));

  const game = floorGame('pof', { root: null });
  if (!game.ok) throw new Error(game.error.error);
  const { item } = FloorL2Schema.parse(buildL2Page(game.data, 'pipeline', 'expeditions.north-pass'));
  if (item.kind !== 'pipeline') throw new Error('Expected the expedition record page');

  const shown = item.linksLost?.length ?? 0;
  expect(shown).toBeLessThanOrEqual(40);
  expect(item.linksCut).toBe(links.length - shown);
});
