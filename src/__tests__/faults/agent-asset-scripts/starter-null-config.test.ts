import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

it.each(['game.poof.json', 'theme.json'])('reports %s when it contains null', (invalidFile) => {
  const game = makeTempDir('starter-check-');
  const files = {
    'game.poof.json': JSON.stringify({ format: 'pof.engine-game/1', id: 'racing', title: 'Dust Run' }),
    'theme.json': JSON.stringify({
      format: 'pof.starter-theme/1',
      palette: { background: '#101018' },
      names: { game: 'Dust Run' },
      tuning: { speed: 1 },
      variants: [],
    }),
    'index.html': '<script type="module" src="./main.ts"></script>',
    'main.ts': 'window.__game = { ready: true, state: () => ({}) };',
    'SHAPE.md': 'Edit theme.json to change the look.',
    'README.md': 'Dust Run. Steer with the arrow keys.',
  };
  for (const [file, contents] of Object.entries(files)) {
    writeFileSync(path.join(game, file), file === invalidFile ? 'null' : contents);
  }

  const result = spawnSync(process.execPath, [
    'scripts/showcase-build/starter-kit/tools/check.mjs', game, '--genre', 'racing',
  ], { encoding: 'utf8' });
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  expect(result.status, output).toBe(1);
  expect(output).toContain(invalidFile);
});
