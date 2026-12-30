import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '../helpers/temp-dirs';

const manifest = 'game.poof.json';
const theme = 'theme.json';
const files = {
  [manifest]: JSON.stringify({ format: 'pof.engine-game/1', id: 'racing', title: 'Dust Run' }),
  [theme]: JSON.stringify({
    format: 'pof.starter-theme/1',
    palette: {},
    names: {},
    tuning: {},
    variants: [],
  }),
  'index.html': '<script type="module" src="./main.ts"></script>',
  'main.ts': 'window.__game = { ready: true, state: () => ({}) };',
  'SHAPE.md': 'Edit theme.json to change the look.',
  'README.md': 'Dust Run. Steer with the arrow keys.',
};

function check(overrides: Partial<Record<keyof typeof files, string>> = {}, empty = false) {
  const game = makeTempDir('starter-check-');
  for (const [file, contents] of Object.entries(empty ? {} : { ...files, ...overrides })) {
    writeFileSync(path.join(game, file), contents);
  }
  const result = spawnSync(process.execPath, [
    'scripts/showcase-build/starter-kit/tools/check.mjs', game, '--genre', 'racing',
  ], { encoding: 'utf8' });
  if (result.error) throw result.error;
  return { status: result.status, output: result.stdout + result.stderr };
}

it('accepts a starter with valid manifest and theme objects', () => {
  const { status, output } = check();
  expect(status, output).toBe(0);
  expect(output).toContain('contract: ok');
});

it.each([manifest, theme])('rejects null in %s', (file) => {
  const { status, output } = check({ [file]: 'null' });
  expect(status, output).toBe(1);
  expect(output).toContain(`${file} must be a JSON object`);
});

it('reports both null configs alongside problems in other files', () => {
  const { status, output } = check({
    [manifest]: 'null',
    [theme]: 'null',
    'main.ts': Array.from({ length: 30 }, (_, i) => `import "package-${i}";`).join('\n'),
  });
  expect(status, output).toBe(1);
  expect(output).toContain(`${manifest} must be a JSON object`);
  expect(output).toContain(`${theme} must be a JSON object`);
  expect(output.match(/main\.ts imports /g)).toHaveLength(30);
});

it.each(['false', '0', '""', '[]'])('rejects non-object JSON (%s)', (value) => {
  const { status, output } = check({ [manifest]: value, [theme]: value });
  expect(status, output).toBe(1);
  expect(output).toContain(`${manifest} must be a JSON object`);
  expect(output).toContain(`${theme} must be a JSON object`);
});

it('lists the required files missing from an empty starter', () => {
  const { status, output } = check({}, true);
  expect(status, output).toBe(1);
  for (const file of Object.keys(files)) expect(output).toContain(`missing ${file}`);
});
