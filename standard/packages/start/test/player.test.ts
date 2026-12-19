/** The real light player opened by poof-start on a created game: the host page and the game page answer 200. */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { EXIT, STANDARD_DIR, findPoofRoot, runStart, type RunningPlayer } from '../src/index.ts';
import { startLightPlayer } from '../src/play.ts';
import { READY, isolatedGitEnv, makeStarters, makeTemp } from './fixture.ts';

const root = makeTemp('player');
let player: RunningPlayer | undefined;

afterAll(async () => {
  await player?.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
});

describe('poof-start with the real player', () => {
  it('serves the new game on the given port', async () => {
    const starters = makeStarters(root);
    const out: string[] = [];
    const r = await runStart([READY, '--name', 'Smoke Jump', '--starters', starters, '--dir', join(root, 'game'), '--port', '4521'], {
      out: (t) => out.push(t),
      err: (t) => out.push(t),
      cwd: root,
      home: join(root, 'home'),
      standardDir: STANDARD_DIR,
      poofRoot: findPoofRoot(STANDARD_DIR),
      play: startLightPlayer,
      git: { env: isolatedGitEnv(root) },
    });
    player = r.player;
    expect(r.code, out.join('\n')).toBe(EXIT.ok);
    expect(player).toBeDefined();
    const url = player?.url ?? '';
    expect(url).toMatch(/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/);
    expect((await fetch(url)).status).toBe(200);
    const game = await fetch(new URL('/game/', url));
    expect(game.status).toBe(200);
    expect(await game.text()).toContain('main.ts');
    const meta = (await (await fetch(new URL('/__poof/game.json', url))).json()) as { id: string; title: string };
    expect(meta).toMatchObject({ id: 'smoke-jump', title: 'Smoke Jump' });
  }, 60_000);
});
