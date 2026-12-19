/** Test fixtures: a temp starters folder (one ready, one pending starter) and an isolated git environment. */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gitEnv } from '../src/git.ts';

export const READY = 'platformer';
export const PENDING = 'racing';

export const STARTER_ENGINE_GAME = {
  format: 'pof.engine-game/1',
  id: READY,
  title: 'Platformer',
  version: '0.1.0',
  data: ['data/level.json'],
  saves: { stores: ['local'] },
};

export function makeTemp(prefix: string): string {
  return mkdtempSync(join(tmpdir(), `poof-start-${prefix}-`));
}

const json = (x: unknown): string => `${JSON.stringify(x, null, 2)}\n`;

/** `<root>/starters/` with index.json and the ready starter's folder; returns the starters dir. */
export function makeStarters(root: string): string {
  const dir = join(root, 'starters');
  const game = join(dir, READY);
  mkdirSync(join(game, 'art'), { recursive: true });
  mkdirSync(join(game, 'data'), { recursive: true });
  writeFileSync(join(game, 'data', 'level.json'), json({ goal: 10 }));
  writeFileSync(
    join(dir, 'index.json'),
    json({
      format: 'pof.starters/1',
      starters: [
        { genre: READY, framework: 'web-action', dir: READY, title: 'Platformer', pitch: 'Run and jump to the goal.', status: 'ready' },
        { genre: PENDING, framework: 'web-action', dir: PENDING, title: 'Racing', pitch: 'Three laps, two rivals.', status: 'pending' },
      ],
    }),
  );
  writeFileSync(join(game, 'game.poof.json'), json(STARTER_ENGINE_GAME));
  writeFileSync(
    join(game, 'theme.json'),
    json({ format: 'pof.starter-theme/1', palette: { background: '#101018' }, names: { game: 'Jump', hero: 'Ada' }, tuning: { speed: 1 }, variants: [] }),
  );
  writeFileSync(
    join(game, 'index.html'),
    '<!doctype html>\n<html><head><meta charset="utf-8"><title>Platformer</title></head><body><div id="t"></div><script type="module" src="./main.ts"></script></body></html>\n',
  );
  writeFileSync(
    join(game, 'main.ts'),
    "const el = document.getElementById('t');\nif (el) el.textContent = 'ready';\n(window as unknown as { __game: unknown }).__game = { ready: true, state: () => ({}) };\n",
  );
  writeFileSync(join(game, 'SHAPE.md'), '# Shape\n\nEdit theme.json.\n');
  writeFileSync(join(game, 'art', 'hero.webp'), 'not really a picture');
  return dir;
}

/** A process env whose git reads only a temp global config (test identity) and no system config. */
export function isolatedGitEnv(root: string): NodeJS.ProcessEnv {
  const cfg = join(root, 'gitconfig');
  writeFileSync(cfg, '[user]\n\tname = Poof Start Test\n\temail = poof-start-test@localhost\n[init]\n\tdefaultBranch = main\n[commit]\n\tgpgsign = false\n');
  // gitEnv drops GIT_DIR and friends, which a pre-commit hook running these tests would have set.
  return { ...gitEnv(process.env), GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
}
