import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseEngineGame, parseGameManifest } from '@pof-std/contracts';
import { EXIT, STANDARD_DIR, findPoofRoot, runStart, type PlayStart, type StartDeps } from '../src/index.ts';
import { PENDING, READY, STARTER_ENGINE_GAME, isolatedGitEnv, makeStarters, makeTemp } from './fixture.ts';

let root: string;
let starters: string;
let gitEnv: NodeJS.ProcessEnv;
let n = 0;

beforeAll(() => {
  root = makeTemp('run');
  starters = makeStarters(root);
  gitEnv = isolatedGitEnv(root);
});
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));

const fresh = (): string => join(root, 'games', `g${++n}`);

function harness(over: Partial<StartDeps> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const plays: { gameDir: string; port: number }[] = [];
  const play: PlayStart = async (gameDir, port) => {
    plays.push({ gameDir, port });
    return { ok: true, player: { url: `http://127.0.0.1:${port}/`, close: async () => {} } };
  };
  const deps: StartDeps = {
    out: (t) => out.push(t),
    err: (t) => err.push(t),
    cwd: root,
    home: join(root, 'home'),
    standardDir: STANDARD_DIR,
    poofRoot: findPoofRoot(STANDARD_DIR),
    play,
    git: { env: gitEnv },
    ...over,
  };
  return { deps, out, err, plays, text: () => [...out, ...err].join('\n') };
}

const git = (dir: string, ...args: string[]): string =>
  spawnSync('git', args, { cwd: dir, env: gitEnv, encoding: 'utf8' }).stdout.trim();

describe('poof-start exit codes', () => {
  it('1: bad arguments print the usage', async () => {
    const h = harness();
    expect((await runStart([], h.deps)).code).toBe(EXIT.usage);
    expect(h.text()).toMatch(/usage:/);
  });

  it('2: an unknown genre lists every genre id with its title', async () => {
    const h = harness();
    expect((await runStart(['kart', '--starters', starters, '--no-play'], h.deps)).code).toBe(EXIT.unknownGenre);
    expect(h.text()).toMatch(/platformer\s+Platformer/);
    expect(h.text()).toMatch(/racing\s+Racing/);
  });

  it('3: a pending starter is refused, naming the ready ones', async () => {
    const h = harness();
    expect((await runStart([PENDING, '--starters', starters, '--no-play'], h.deps)).code).toBe(EXIT.pending);
    expect(h.text()).toMatch(/the Racing starter is not ready yet/);
    expect(h.text()).toMatch(/Ready now:\n\s+platformer\s+Platformer/);
  });

  it('5: a missing or invalid index, a missing ready folder, an invalid starter manifest', async () => {
    const h = harness();
    expect((await runStart([READY, '--starters', join(root, 'nowhere')], h.deps)).code).toBe(EXIT.badStarters);
    expect(h.text()).toMatch(/does not exist/);

    const bad = join(root, 'bad-starters');
    mkdirSync(join(bad, READY), { recursive: true });
    writeFileSync(join(bad, 'index.json'), '{ not json');
    expect((await runStart([READY, '--starters', bad], harness().deps)).code).toBe(EXIT.badStarters);
    writeFileSync(join(bad, 'index.json'), JSON.stringify({ format: 'pof.starters/1', starters: [{ genre: 'mech', framework: 'web-action', dir: 'mech', title: 'Mech', pitch: 'p', status: 'ready' }] }));
    const h2 = harness();
    expect((await runStart(['mech', '--starters', bad, '--dir', fresh()], h2.deps)).code).toBe(EXIT.badStarters);
    expect(h2.text()).toMatch(/folder is missing/);

    writeFileSync(join(bad, 'index.json'), JSON.stringify({ format: 'pof.starters/1', starters: [{ genre: READY, framework: 'web-action', dir: READY, title: 'P', pitch: 'p', status: 'ready' }] }));
    writeFileSync(join(bad, READY, 'index.html'), '<!doctype html>');
    writeFileSync(join(bad, READY, 'game.poof.json'), JSON.stringify({ ...STARTER_ENGINE_GAME, saves: 'nope' }));
    const target = fresh();
    const h3 = harness();
    expect((await runStart([READY, '--starters', bad, '--dir', target], h3.deps)).code).toBe(EXIT.badStarters);
    expect(h3.text()).toMatch(/not valid pof\.engine-game\/1/);
    expect(existsSync(target)).toBe(false);
  });

  it('4: refuses a non-empty folder and a file, and changes nothing', async () => {
    const target = fresh();
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'mine.txt'), 'keep me');
    const h = harness();
    expect((await runStart([READY, '--starters', starters, '--dir', target, '--no-play'], h.deps)).code).toBe(EXIT.targetRefused);
    expect(h.text()).toMatch(/not empty/);
    expect(existsSync(join(target, 'game.poof.json'))).toBe(false);

    const file = join(root, 'a-file');
    writeFileSync(file, 'x');
    expect((await runStart([READY, '--starters', starters, '--dir', file, '--no-play'], harness().deps)).code).toBe(EXIT.targetRefused);
  });

  it('4: a folder that cannot be written is a plain message, not a crash', async () => {
    const file = join(root, 'in-the-way');
    writeFileSync(file, 'x');
    const h = harness();
    expect((await runStart([READY, '--starters', starters, '--dir', join(file, 'game')], h.deps)).code).toBe(EXIT.targetRefused);
    expect(h.err.join('\n')).toMatch(/could not write the game folder .*in-the-way/);
    expect(h.plays).toEqual([]);
  });

  it('4: refuses a folder inside the Poof copy that holds the CLI, before writing', async () => {
    const inside = join(STANDARD_DIR, 'packages', 'start', 'test', `.never-${process.pid}`);
    const h = harness();
    expect((await runStart([READY, '--starters', starters, '--dir', inside, '--no-play'], h.deps)).code).toBe(EXIT.targetRefused);
    expect(h.text()).toMatch(/inside the Poof copy/);
    expect(existsSync(inside)).toBe(false);
  });

  it('6: the game is created but the player did not start', async () => {
    const h = harness({ play: async () => ({ ok: false, problems: ['port trouble'] }) });
    const r = await runStart([READY, '--starters', starters, '--dir', fresh()], h.deps);
    expect(r.code).toBe(EXIT.playFailed);
    expect(h.text()).toMatch(/port trouble/);
  });
});

describe('poof-start creates the game (exit 0)', () => {
  it('copies the starter, rewrites game.poof.json, writes pof.game.json, commits once, and --no-play starts nothing', async () => {
    const target = fresh();
    const h = harness();
    const r = await runStart([READY, '--name', 'Dust Run', '--starters', starters, '--dir', target, '--no-play'], h.deps);
    expect(r.code).toBe(EXIT.ok);
    expect(r.player).toBeUndefined();
    expect(h.plays).toEqual([]);
    for (const f of ['index.html', 'main.ts', 'theme.json', 'SHAPE.md', 'art/hero.webp']) expect(existsSync(join(target, f))).toBe(true);

    const manifest = JSON.parse(readFileSync(join(target, 'pof.game.json'), 'utf8')) as unknown;
    expect(manifest).toEqual({ format: 'pof.game/1', id: 'dust-run', title: 'Dust Run', framework: 'web-action', engine: { kind: 'web' } });
    expect(Object.keys(manifest as object)).toEqual(['format', 'id', 'title', 'framework', 'engine']);
    expect(parseGameManifest(manifest).ok).toBe(true);

    const engine = JSON.parse(readFileSync(join(target, 'game.poof.json'), 'utf8')) as Record<string, unknown>;
    expect(engine).toEqual({ ...STARTER_ENGINE_GAME, id: 'dust-run', title: 'Dust Run' });
    expect(parseEngineGame(engine).ok).toBe(true);

    expect(git(target, 'rev-list', '--count', 'HEAD')).toBe('1');
    expect(git(target, 'log', '-1', '--format=%s')).toBe('Start Dust Run from the Poof Platformer starter');
    expect(git(target, 'status', '--porcelain')).toBe('');
    expect(git(target, 'rev-parse', '--show-toplevel').toLowerCase()).toBe(target.replace(/\\/g, '/').toLowerCase());
  });

  it('defaults to <home>/poof-games/<genre> and the starter title; an empty existing folder is fine', async () => {
    const h = harness();
    const home = join(root, 'home');
    mkdirSync(join(home, 'poof-games', READY), { recursive: true });
    const r = await runStart([READY.toUpperCase(), '--starters', starters, '--no-play'], h.deps);
    expect(r.code).toBe(EXIT.ok);
    expect(r.gameDir).toBe(join(home, 'poof-games', READY));
    const m = JSON.parse(readFileSync(join(home, 'poof-games', READY, 'pof.game.json'), 'utf8')) as { id: string; title: string };
    expect(m).toMatchObject({ id: READY, title: 'Platformer' });
  });

  it('warns and still exits 0 when git is missing', async () => {
    const target = fresh();
    const h = harness({ git: { bin: 'git-not-installed-poof-start', env: gitEnv } });
    expect((await runStart([READY, '--starters', starters, '--dir', target, '--no-play'], h.deps)).code).toBe(EXIT.ok);
    expect(h.text()).toMatch(/git is not installed/);
    expect(existsSync(join(target, '.git'))).toBe(false);
    expect(existsSync(join(target, 'pof.game.json'))).toBe(true);
  });

  it('opens the player on --port and prints the folder, the URL and what to do next', async () => {
    const target = fresh();
    const h = harness();
    const r = await runStart([READY, '--starters', starters, '--dir', target, '--port', '4521'], h.deps);
    expect(r.code).toBe(EXIT.ok);
    expect(h.plays).toEqual([{ gameDir: target, port: 4521 }]);
    const text = h.out.join('\n');
    expect(text).toContain(`game folder: ${target}`);
    expect(text).toContain('http://127.0.0.1:4521/');
    expect(text).toContain('Play it first. Then tell your agent what to change.');
    expect(text).toMatch(/Ctrl\+C/);
  });
});
