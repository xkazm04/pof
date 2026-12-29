import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { readStations } from '@/lib/games/combatLab/readStations';

it('lists only actual stations when one lane reports an empty station list', () => {
  const root = makeTempDir('pof-empty-stations-');
  const dir = 'arena_stations';
  fs.mkdirSync(path.join(root, dir));
  fs.writeFileSync(path.join(root, dir, 'movement.json'), JSON.stringify({
    schema: 'gtai.arena-station/1', lane: 'movement', stations: [],
  }));
  fs.writeFileSync(path.join(root, dir, 'arena.json'), JSON.stringify({
    schema: 'gtai.arena-station/1', lane: 'arena', stations: [{ id: 'range', name: 'Range' }],
  }));

  const { items } = readStations(dir, [{ id: 'main', label: 'Game root', root }]);
  expect(items.map((item) => item.id)).toEqual(['range']);
});
