import { NextRequest } from 'next/server';
import { expect, it } from 'vitest';
import { GET } from '@/app/api/games/[gameId]/floor/combat/route';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { put } from '@/__tests__/lib/floor/combat/shapes';
import { recordCombat } from '@/lib/game-status/combat';
import { setRecords } from '@/lib/game-status/records';
import { registerGame } from '@/lib/games/registered/registeredGames';
import type { FloorCombat } from '@/lib/floor/model/combat';

it('links the matching weapon name without linking a different Japanese name to the same record', async () => {
  const gameId = 'localized-weapon-match';
  const root = makeTempDir('pof-localized-combat-');
  put(root, 'pof.game.json', { format: 'pof.game/1', id: gameId, title: 'Weapon Trials', engine: { kind: 'unity' } });
  expect(registerGame(root)).toMatchObject({ ok: true });
  expect(setRecords(gameId, {
    collection: 'weapons', label: 'Weapons', records: [{ id: 'spear', name: '槍' }],
  })).toMatchObject({ ok: true });
  put(root, 'combat.json', {
    format: 'pof.combat/1',
    weapons: [{ id: 'trial-sword', name: '剣' }, { id: 'trial-spear', name: '槍' }],
    enemies: [{ id: 'target' }],
    cells: [
      { weapon: 'trial-sword', enemy: 'target', seconds: 2 },
      { weapon: 'trial-spear', enemy: 'target', seconds: 4 },
    ],
  });
  expect(recordCombat(gameId, { id: 'trial', title: 'Weapon trial', file: 'combat.json' })).toMatchObject({ ok: true });

  const response = await GET(new NextRequest(`http://localhost/api/games/${gameId}/floor/combat`), {
    params: Promise.resolve({ gameId }),
  });
  const body: { success: boolean; data: FloorCombat } = await response.json();
  expect(body.success).toBe(true);
  const weapons = body.data.results.find((result) => result.id === 'trial')!.weapons;
  expect(weapons.find((weapon) => weapon.id === 'trial-spear')?.tell?.id).toBe('spear');
  const sword = weapons.find((weapon) => weapon.id === 'trial-sword');
  expect(sword?.name).toBe('剣');
  expect(sword?.page).toBeUndefined();
  expect(sword?.tell).toBeUndefined();
});
