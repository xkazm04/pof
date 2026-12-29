import { expect, it } from 'vitest';
import { GameIndex } from '@/components/floor/find/findIndex';
import { findAll } from '@/components/floor/find/groups';

it('matches a quoted phrase at whole-word boundaries', () => {
  const gameId = 'armory';
  const index = new GameIndex(gameId);
  for (const [id, name] of [['sword', 'Iron Sword'], ['swordfish', 'Iron Swordfish']]) {
    index.add({
      id, name, kind: 'row', g: gameId, gameTitle: 'Armory', sub: '', type: 'Item',
      where: 'Items', at: { layer: 'room', room: 'items' },
    }, { path: [] });
  }

  const names = findAll([index], '"iron sword"', { gameId }).groups.flatMap((group) => group.docs.map((doc) => doc.name));
  expect(names).toContain('Iron Sword');
  expect(names).not.toContain('Iron Swordfish');
});
