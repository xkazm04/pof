import { expect, it } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { setRecords } from '@/lib/floor/read/recordsAnswer';
import { FloorL2Schema } from '@/lib/floor/types';

const self = { collection: 'expeditions', id: 'north-pass' };
const missingLinks = (count: number) => Array.from({ length: count }, (_, i) => ({
  collection: 'landmarks', id: `landmark-${i + 1}`,
}));

function expeditionPage(links: (typeof self)[], incoming = 0) {
  const saved = setRecords('pof', {
    collection: self.collection,
    label: 'Expeditions',
    by: 'cartographer',
    records: [
      { id: self.id, name: 'North Pass', links },
      ...Array.from({ length: incoming }, (_, i) => ({
        id: `expedition-${i + 1}`, name: `Expedition ${i + 1}`, links: [self],
      })),
    ],
  }, { places: { gameRoot: null } });
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  const game = floorGame('pof', { root: null });
  if (!game.ok) throw new Error(game.error.error);
  const { item } = FloorL2Schema.parse(buildL2Page(game.data, 'pipeline', 'expeditions.north-pass'));
  if (item.kind !== 'pipeline') throw new Error('Expected the expedition record page');
  return item;
}

it('leaves the link fields absent for a record with no links', () => {
  const item = expeditionPage([]);
  expect(item.links).toBeUndefined();
  expect(item.linksLost).toBeUndefined();
  expect(item.linksCut).toBeUndefined();
});

it('lists a self-link once and names the unresolved target', () => {
  const item = expeditionPage([self, ...missingLinks(1)]);
  expect(item.links).toEqual([{ kind: 'pipeline', key: 'expeditions.north-pass', desc: 'Named in this record' }]);
  expect(item.linksLost).toEqual([{ name: 'landmarks: landmark-1' }]);
  expect(item.linksCut).toBeUndefined();
});

it.each([40, 41, 80])('reports omissions when a record names %s unresolved targets', (count) => {
  const item = expeditionPage(missingLinks(count));
  expect(item.links).toBeUndefined();
  expect(item.linksLost).toHaveLength(40);
  expect(item.linksLost?.at(-1)?.name).toBe('landmarks: landmark-40');
  expect(item.linksCut).toBe(count === 40 ? undefined : count - 40);
});

it('adds the omissions from resolved and unresolved links', () => {
  const item = expeditionPage([self, ...missingLinks(43)], 41);
  expect(item.links).toHaveLength(40);
  expect(item.links?.[0]?.key).toBe('expeditions.north-pass');
  expect(item.linksLost).toHaveLength(40);
  expect(item.linksCut).toBe(5);
});
