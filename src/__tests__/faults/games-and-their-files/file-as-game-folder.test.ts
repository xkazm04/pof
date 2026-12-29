import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { listGameSummaries } from '@/lib/games/gameList';

it('leaves the built-in game out of the list when its override names a file', () => {
  const checkout = makeTempDir('pof-fault-game-root-');
  const file = path.join(checkout, 'pof.game.json');
  fs.writeFileSync(file, JSON.stringify({
    format: 'pof.game/1', id: 'rtai', title: 'RTAI', engine: { kind: 'godot' },
  }));
  const idsWithRoot = (root: string) => listGameSummaries({
    env: { POF_GAME_ROOT_GTAI: root },
    repoRoot: checkout,
  }).map((game) => game.id);

  expect(idsWithRoot(checkout)).toContain('gtai');
  expect(idsWithRoot(file)).not.toContain('gtai');
});
