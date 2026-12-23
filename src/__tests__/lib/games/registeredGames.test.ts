/**
 * Games as data (WP-H1): a folder holding `pof.game.json` is registered with no code change and resolves through
 * the server's `resolveGame`; a built-in id can never be registered; a broken registration is LISTED with its reason;
 * the workspace root sits beside the DB (`POF_DB_PATH`), never under the repo; the pure registry answers sanely for a
 * registered id (no canon profile, no pipelines).
 *
 * Containment: the DB and every game folder live in one throwaway temp folder.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { Slug } from '@pof-std/contracts';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-registered-games-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  delete process.env.POF_OPERATOR_TOKEN;
  return dir;
});

import { listGameSummaries } from '@/lib/games/gameList';
import {
  RESERVED_GAME_IDS, evidenceDirForGame, listRegisteredGames, registerGame, resolveGame, resolveRegisteredGame,
} from '@/lib/games/registered/registeredGames';
import { getRegisteredGamesDb } from '@/lib/games/registered/registeredDb';
import { toGameDef } from '@/lib/games/registered/toGameDef';
import { workspaceRootFor } from '@/lib/games/registered/workspaceRoot';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';
import {
  REGISTERED_GAME_SHAPE, authoringProfileOf, authoringProfileOrNull, catalogsForGame, getGame, isGameId,
} from '@/lib/games/registry';
import { gamePipelineRows, scopeCatalogIds, engineStateOf } from '@/lib/games/scope';
import { GAME_ID_PATTERN, isWellFormedGameId } from '@/lib/games/types';
import { gameDefFromSummary } from '@/lib/games/gameSummary';
import { GET, POST } from '@/app/api/games/route';

const GAMES_DIR = path.join(TMP, 'games');

function gameFolder(name: string, manifest: unknown | string | null): string {
  const dir = path.join(GAMES_DIR, name);
  fs.mkdirSync(dir, { recursive: true });
  if (manifest !== null) fs.writeFileSync(path.join(dir, 'pof.game.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  return dir;
}
const manifest = (over: Record<string, unknown> = {}) => ({
  format: 'pof.game/1', id: 'neon-run', title: 'Neon Run', framework: 'arcade-runner', engine: { kind: 'web' }, ...over,
});

beforeEach(() => {
  getRegisteredGamesDb().exec('DELETE FROM registered_games');
  fs.rmSync(GAMES_DIR, { recursive: true, force: true });
});
afterAll(() => { fs.rmSync(GAMES_DIR, { recursive: true, force: true }); });

describe('registerGame', () => {
  it('registers a web game from its folder, with no code change; it lists and resolves server-side', () => {
    const root = gameFolder('neon', manifest());
    const r = registerGame(root);
    expect(r).toMatchObject({ ok: true, data: { created: true, game: { id: 'neon-run', title: 'Neon Run', engine: { kind: 'web' }, framework: 'arcade-runner', builtIn: false, root } } });
    const summaries = listGameSummaries();
    expect(summaries.filter((g) => !g.builtIn).map((g) => g.id)).toEqual(['neon-run']);
    expect(summaries.find((g) => g.id === 'neon-run')?.problem).toBeUndefined();
    const game = resolveGame('neon-run');
    expect(game).toMatchObject({ ok: true, data: { id: 'neon-run', title: 'Neon Run', framework: 'arcade-runner', engine: { kind: 'web', root }, manifest: [], canonProfiles: [] } });
    // Built-ins resolve from code, unchanged.
    expect(resolveGame('gtai')).toEqual({ ok: true, data: getGame('gtai') });
  });

  it('registers a folder whose manifest was saved with a byte order mark', () => {
    expect(registerGame(gameFolder('bom', `\uFEFF${JSON.stringify(manifest())}`))).toMatchObject({ ok: true, data: { game: { id: 'neon-run' } } });
  });

  it('re-reads the manifest on every resolve: the game repo owns the truth', () => {
    const root = gameFolder('neon', manifest());
    registerGame(root);
    fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify(manifest({ title: 'Neon Run II', engine: { kind: 'story' } })));
    expect(resolveGame('neon-run')).toMatchObject({ ok: true, data: { title: 'Neon Run II', engine: { kind: 'story', root } } });
  });

  it('a repeat registration of the same folder is a no-op success', () => {
    const root = gameFolder('neon', manifest());
    registerGame(root);
    expect(registerGame(root)).toMatchObject({ ok: true, data: { created: false } });
    expect(listRegisteredGames()).toHaveLength(1);
  });

  it('refuses a built-in id: a folder can never register or shadow pof / gtai', () => {
    for (const id of ['pof', 'gtai']) {
      const r = registerGame(gameFolder(`shadow-${id}`, manifest({ id })));
      expect(r).toMatchObject({ ok: false, error: expect.stringMatching(new RegExp(`"${id}" is a built-in game id`)) });
    }
    expect(listRegisteredGames()).toEqual([]);
    expect(getGame('gtai').title).toBe('GTAI: Uprising');
  });

  it('refuses a relative path, a missing folder, a missing or invalid manifest — each with its reason', () => {
    // No static segment sits beside /api/games/[gameId] since the Blueprint routes retired (2026-12-21).
    expect(RESERVED_GAME_IDS).toEqual([]);
    expect(registerGame('games/neon')).toMatchObject({ ok: false, error: expect.stringMatching(/not an absolute path/) });
    expect(registerGame(42)).toMatchObject({ ok: false, error: expect.stringMatching(/non-empty string/) });
    expect(registerGame(path.join(GAMES_DIR, 'nowhere'))).toMatchObject({ ok: false, error: expect.stringMatching(/is not on disk/) });
    expect(registerGame(gameFolder('empty', null))).toMatchObject({ ok: false, error: expect.stringMatching(/no pof\.game\.json in/) });
    expect(registerGame(gameFolder('junk', '{ nope'))).toMatchObject({ ok: false, error: expect.stringMatching(/is not JSON/) });
    expect(registerGame(gameFolder('bad', manifest({ engine: { kind: 'unity' } })))).toMatchObject({ ok: false, error: expect.stringMatching(/not a valid pof\.game\/1 manifest \(engine\.kind: /) });
    expect(listRegisteredGames()).toEqual([]);
  });

  it('refuses a folder inside the PoF repo: a game lives in its own repo', () => {
    const root = gameFolder('inside', manifest());
    expect(registerGame(root, { repoRoot: GAMES_DIR })).toMatchObject({ ok: false, error: expect.stringMatching(/is inside the PoF repo/) });
  });

  it('refuses an id registered from another folder, and a folder whose manifest changed its id', () => {
    const first = gameFolder('neon', manifest());
    registerGame(first);
    const second = gameFolder('neon-copy', manifest());
    expect(registerGame(second)).toMatchObject({ ok: false, error: `game id "neon-run" is already registered from ${first}` });
    fs.writeFileSync(path.join(first, 'pof.game.json'), JSON.stringify(manifest({ id: 'neon-run-2' })));
    expect(registerGame(first)).toMatchObject({ ok: false, error: expect.stringMatching(/already registered as "neon-run"; its manifest now names "neon-run-2"/) });
  });
});

describe('a broken registration is listed with its reason, never dropped or thrown', () => {
  it('folder gone, manifest invalid, manifest id changed', () => {
    const gone = gameFolder('gone', manifest({ id: 'gone-game' }));
    const broken = gameFolder('broken', manifest({ id: 'broken-game' }));
    const renamed = gameFolder('renamed', manifest({ id: 'renamed-game' }));
    for (const r of [gone, broken, renamed]) expect(registerGame(r).ok).toBe(true);
    fs.rmSync(gone, { recursive: true, force: true });
    fs.writeFileSync(path.join(broken, 'pof.game.json'), JSON.stringify(manifest({ id: 'broken-game', format: 'pof.game/9' })));
    fs.writeFileSync(path.join(renamed, 'pof.game.json'), JSON.stringify(manifest({ id: 'other-id' })));

    const listed = listGameSummaries().filter((g) => !g.builtIn);
    expect(listed.map((g) => g.id)).toEqual(['gone-game', 'broken-game', 'renamed-game']);
    expect(listed[0]).toMatchObject({ title: 'gone-game', engine: { kind: 'undecided' }, root: gone, problem: `folder ${gone} is not on disk` });
    expect(listed[1].problem).toMatch(/not a valid pof\.game\/1 manifest \(format: /);
    expect(listed[2].problem).toMatch(/now names id "other-id", but the folder was registered as "renamed-game"/);
    expect(resolveGame('gone-game')).toEqual({ ok: false, error: `folder ${gone} is not on disk` });
    expect(resolveRegisteredGame('nobody')).toEqual({ ok: false, error: '"nobody" is not a registered game' });
  });
});

describe('the list of games', () => {
  const REPO = path.join(GAMES_DIR, 'poof');
  const ids = (env: Record<string, string> = {}) => listGameSummaries({ env, repoRoot: REPO }).map((g) => g.id);

  it('has the built-in settings of a game only while their folder is on disk', () => {
    expect(ids()).toEqual([]);
    gameFolder('gtai', manifest({ id: 'other' }));
    expect(ids()).toEqual(['gtai']);
  });

  it('has a game once when its folder is registered under its own id', () => {
    const root = gameFolder('rtai', manifest({ id: 'rtai' }));
    expect(ids()).toEqual(['gtai']); // the renamed folder serves the settings
    expect(registerGame(root).ok).toBe(true);
    expect(ids()).toEqual(['rtai']);
    expect(ids({ POF_GAME_ROOT_GTAI: gameFolder('elsewhere', manifest({ id: 'x-game' })) })).toEqual(['gtai', 'rtai']);
    expect(resolveGame('gtai').ok).toBe(true); // an old address still opens
  });
});

describe('the game root and the workspace root', () => {
  it('gameRootFor resolves a registered game of any engine kind from the table; POF_GAME_ROOT_<ID> still overrides', () => {
    const root = gameFolder('neon', manifest());
    registerGame(root);
    expect(gameRootFor('neon-run', { env: {} })).toBe(path.resolve(root));
    const other = gameFolder('override', null);
    expect(gameRootFor('neon-run', { env: { POF_GAME_ROOT_NEON_RUN: other } })).toBe(path.resolve(other));
    expect(gameRootFor('neon-run', { env: { POF_GAME_ROOT_NEON_RUN: path.join(TMP, 'typo') } })).toBeNull();
    fs.rmSync(root, { recursive: true, force: true });
    expect(gameRootFor('neon-run', { env: {} })).toBeNull();
    expect(noGameRootReason('neon-run', {})).toBe(`no game root for neon-run: POF_GAME_ROOT_NEON_RUN is unset and the registered folder ${root} is not on disk`);
    expect(noGameRootReason('nobody', {})).toMatch(/nobody is not a registered game/);
  });

  it('built-in resolution is unchanged (gtai reads its declared engine.root against the repo root)', () => {
    expect(gameRootFor('gtai', { env: {}, repoRoot: TMP, exists: () => true })).toBe(path.resolve(TMP, '../gtai'));
    expect(gameRootFor('pof', { env: {} })).toBeNull();
  });

  it('the workspace root resolves beside the DB under a POF_DB_PATH override, created lazily, never under the repo', () => {
    const dbPath = path.join(TMP, 'elsewhere', 'state.db');
    const ws = workspaceRootFor('neon-run', { env: { POF_DB_PATH: dbPath }, create: false });
    expect(ws).toBe(path.join(TMP, 'elsewhere', 'workspaces', 'neon-run'));
    expect(fs.existsSync(ws)).toBe(false);
    expect(workspaceRootFor('neon-run', { env: { POF_DB_PATH: dbPath } })).toBe(ws);
    expect(fs.statSync(ws).isDirectory()).toBe(true);
    // The process default follows this suite's POF_DB_PATH too, and is not inside the repo.
    const def = workspaceRootFor('neon-run', { create: false });
    expect(def).toBe(path.join(TMP, 'db', 'workspaces', 'neon-run'));
    expect(path.relative(process.cwd(), def).startsWith('..')).toBe(true);
    expect(() => workspaceRootFor('../escape')).toThrow(/not a well-formed game id/);
  });

  it('evidenceDirForGame reads a registered manifest, default build/evidence', () => {
    registerGame(gameFolder('neon', manifest({ evidenceDir: 'out/checks' })));
    expect(evidenceDirForGame('neon-run')).toBe('out/checks');
    expect(evidenceDirForGame('gtai')).toBe('build/evidence');
  });
});

describe('the pure registry for a registered id (no canon profile, no pipelines)', () => {
  const REGISTERED = ['items', 'quests', 'vfx'];
  it('toGameDef builds exactly REGISTERED_GAME_SHAPE, no rooms and no designDir', () => {
    const def = toGameDef(manifest({ designDir: 'design' }) as never, 'C:/games/neon');
    expect(def.canonProfiles).toEqual(REGISTERED_GAME_SHAPE.canonProfiles);
    expect(def.manifest).toEqual(REGISTERED_GAME_SHAPE.manifest);
    expect(def).not.toHaveProperty('designDir');
    for (const room of ['nights', 'art', 'decisions', 'voice', 'combatLab', 'cast', 'studio']) expect(def).not.toHaveProperty(room);
  });
  it('catalogsForGame / scope / gamePipelineRows: nothing in manifest; authoring profile is null', () => {
    expect(catalogsForGame('neon-run', REGISTERED)).toEqual({ inManifest: [], offManifest: REGISTERED, planned: [] });
    expect(scopeCatalogIds('neon-run', REGISTERED, false).visible).toEqual([]);
    expect(scopeCatalogIds('neon-run', REGISTERED, true).visible).toEqual(REGISTERED);
    expect(gamePipelineRows('neon-run', REGISTERED, {})).toEqual([]);
    expect(authoringProfileOrNull('neon-run')).toBeNull();
    expect(() => authoringProfileOf('neon-run')).toThrow(/declares no canon profile/);
    expect(authoringProfileOrNull('gtai')).toBe('gtai');
    expect(() => catalogsForGame('Not An Id', REGISTERED)).toThrow(/not a well-formed game id/);
    expect(isGameId('neon-run')).toBe(false); // still the built-in check
  });
  it('the client def from a summary matches the server def; engine state reads evidence-only', () => {
    const def = gameDefFromSummary({ id: 'neon-run', title: 'Neon Run', engine: { kind: 'web' }, framework: 'arcade-runner', builtIn: false, root: 'C:/g' });
    expect(def).toEqual(toGameDef(manifest() as never, 'C:/g'));
    expect(engineStateOf(def)).toEqual({ kind: 'evidence-only', engine: 'web', root: 'C:/g' });
  });
  it('the game-id pattern agrees with the contract Slug', () => {
    for (const s of ['neon-run', 'a1', '0x', 'a', 'A1', '-ab', 'ab_', 'a'.repeat(63), 'a'.repeat(64), '../x', '']) {
      expect(isWellFormedGameId(s), s).toBe(Slug.safeParse(s).success);
    }
    expect(GAME_ID_PATTERN.source).toBe('^[a-z0-9][a-z0-9-]{1,62}$');
  });
});

describe('GET / POST /api/games', () => {
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    POST(new NextRequest('http://localhost/api/games', { method: 'POST', body: JSON.stringify(body), headers }));

  it('lists the built-in settings that have a folder here, and no other built-in', async () => {
    vi.stubEnv('POF_GAME_ROOT_GTAI', gameFolder('gtai', manifest()));
    const json = await (await GET()).json();
    vi.unstubAllEnvs();
    expect(json.success).toBe(true);
    expect(json.data.games.map((g: { id: string; builtIn: boolean }) => [g.id, g.builtIn])).toEqual([['gtai', true]]);
  });

  it('POST registers (201), repeats (200) and refuses with the reason (400); GET then lists it', async () => {
    const root = gameFolder('neon', manifest());
    const created = await post({ root });
    expect(created.status).toBe(201);
    expect((await created.json()).data).toMatchObject({ created: true, game: { id: 'neon-run', builtIn: false } });
    expect((await post({ root })).status).toBe(200);
    const refused = await post({ root: gameFolder('pofclone', manifest({ id: 'pof' })) });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toMatch(/"pof" is a built-in game id/);
    const games = (await (await GET()).json()).data.games;
    expect(games.find((g: { id: string }) => g.id === 'neon-run')).toMatchObject({ title: 'Neon Run', engine: { kind: 'web' }, framework: 'arcade-runner' });
  });

  it('POST is operator-guarded: a cross-site browser request is refused', async () => {
    const res = await post({ root: gameFolder('neon', manifest()) }, { origin: 'https://evil.example', host: 'localhost' });
    expect(res.status).toBe(403);
    expect(listRegisteredGames()).toEqual([]);
  });
});
