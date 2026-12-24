/**
 * A moved game is found again: the owner points a known game at another folder, everything kept under its id stays, and
 * nothing that was read from the old folder is served afterwards. An agent can not do it and is told what to ask.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import { z } from 'zod';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-move-game-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  delete process.env.POF_OPERATOR_TOKEN;
  return dir;
});

import { listGameSummaries } from '@/lib/games/gameList';
import { gameRootFor } from '@/lib/games/gameRoot';
import { moveGame } from '@/lib/games/registered/moveGame';
import { registerGame, resolveGame } from '@/lib/games/registered/registeredGames';
import { createRegisteredGamesTable, getRegisteredGamesDb, listRegisteredRows } from '@/lib/games/registered/registeredDb';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { found, serveFloor } from '@/lib/floor/read/serve';
import { resolveGameFile } from '@/lib/floor/read/places';
import { dependOnFile } from '@/lib/floor/read/deps';
import { keptArea } from '@/lib/floor/read/area';
import { resolveOnce } from '@/lib/floor/read/once';
import { mintGateToken } from '@/lib/voice/gate';
import { PATCH } from '@/app/api/games/route';
import { GET as WHERE } from '@/app/api/games/[gameId]/where/route';
import { GET as RECORDS } from '@/app/api/games/[gameId]/records/route';

const GAMES = path.join(TMP, 'games');
const manifest = (id = 'neon-run', title = 'Neon Run') => JSON.stringify({ format: 'pof.game/1', id, title, engine: { kind: 'web' } });
function folder(name: string, text: string | null = manifest()): string {
  const dir = path.join(GAMES, name);
  fs.mkdirSync(dir, { recursive: true });
  if (text !== null) fs.writeFileSync(path.join(dir, 'pof.game.json'), text);
  return dir;
}
function registered(): string {
  const old = folder('old');
  expect(registerGame(old)).toMatchObject({ ok: true });
  return old;
}
const row = () => listRegisteredRows(getRegisteredGamesDb())[0];
beforeEach(() => { getRegisteredGamesDb().exec('DELETE FROM registered_games'); fs.rmSync(GAMES, { recursive: true, force: true }); });
// The database stays open: the next run's setup sweeps it.
afterAll(() => { fs.rmSync(GAMES, { recursive: true, force: true }); });

describe('moveGame', () => {
  it('says what would happen and changes nothing until it is confirmed; the id and date stay', () => {
    const old = registered();
    const added = row().added_at;
    const now = folder('new');
    fs.rmSync(old, { recursive: true, force: true });
    const ask = moveGame({ id: 'neon-run', root: now });
    expect(ask).toMatchObject({ ok: true, data: { moved: false, from: old, to: now, says: expect.stringContaining(`The old folder ${old} does not answer`) } });
    expect(row().root).toBe(old);
    expect(moveGame({ id: 'neon-run', root: now, confirm: true })).toMatchObject({ ok: true, data: { moved: true, game: { id: 'neon-run', root: now } } });
    expect(row()).toEqual({ id: 'neon-run', root: now, added_at: added, title: 'Neon Run' });
    expect(resolveGame('neon-run')).toMatchObject({ ok: true, data: { engine: { root: now } } });
  });

  it('names both folders when there are two copies, and writes nothing in either', () => {
    const old = registered(), copy = folder('copy');
    const ask = moveGame({ root: copy });
    expect(ask).toMatchObject({ ok: true, data: { id: 'neon-run', moved: false } });
    if (!ask.ok) return;
    expect(ask.data.says).toContain('two copies');
    for (const dir of [old, copy]) expect(ask.data.says).toContain(dir);
    moveGame({ root: copy, confirm: true });
    for (const dir of [old, copy]) expect(fs.readdirSync(dir)).toEqual(['pof.game.json']);
  });

  it('takes a folder only when its manifest names the same id, by the rules of registering', () => {
    registered();
    const other = folder('other', manifest('other-game'));
    registerGame(other);
    const move = (root: unknown, more: object = {}) => moveGame({ id: 'neon-run', root, confirm: true, ...more });
    expect(move(folder('renamed', manifest('neon-2')))).toMatchObject({ ok: false, error: expect.stringMatching(/names "neon-2", and this game is "neon-run".*put "id": "neon-run"/) });
    expect(move(folder('builtin', manifest('pof')))).toMatchObject({ ok: false, error: expect.stringContaining('built-in') });
    expect(move(other)).toMatchObject({ ok: false, error: expect.stringContaining('other-game') });
    expect(moveGame({ id: 'neon-run', root: folder('in') }, { repoRoot: GAMES })).toMatchObject({ ok: false, error: expect.stringContaining('inside the PoF repo') });
    expect(move(folder('env'), {}).ok).toBe(true);
    expect(moveGame({ id: 'nobody', root: folder('x', manifest('nobody')) })).toMatchObject({ ok: false, error: '"nobody" is not a registered game' });
    expect(moveGame({ id: 'neon-run', root: folder('y') }, { env: { POF_GAME_ROOT_NEON_RUN: GAMES } })).toMatchObject({ ok: false, error: expect.stringContaining('POF_GAME_ROOT_NEON_RUN is set') });
  });

  it('never advises to change the id in the folder of another game Poof knows', () => {
    registered();
    const other = folder('other', manifest('other-run', 'Other Run'));
    expect(registerGame(other)).toMatchObject({ ok: true });
    const r = moveGame({ id: 'neon-run', root: other, confirm: true });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('another game Poof knows, "Other Run"') });
    if (!r.ok) expect(r.error).not.toContain('"id"');
    expect(row().root).not.toBe(other);
  });

  it('accepts a quoted path and the manifest file itself; answers the other mistakes with what to do', () => {
    const dir = folder('typed');
    for (const typed of [`"${dir}"`, `'${dir}'`, path.join(dir, 'pof.game.json'), `"${path.join(dir, 'pof.game.json')}"`]) {
      getRegisteredGamesDb().exec('DELETE FROM registered_games');
      expect(registerGame(typed), typed).toMatchObject({ ok: true, data: { game: { root: dir } } });
    }
    expect(registerGame(folder('empty', null))).toMatchObject({ ok: false, error: expect.stringContaining('Give the folder that has that file at its top') });
    const file = path.join(folder('f'), 'note.txt');
    fs.writeFileSync(file, 'x');
    expect(registerGame(file)).toMatchObject({ ok: false, error: expect.stringContaining('is a file, not a folder') });
    const locked = () => { throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }); };
    expect(registerGame(folder('locked'), { readFile: locked })).toMatchObject({ ok: false, error: expect.stringContaining('Allow your user account to read it') });
  });

  it('POF_GAME_ROOT_<ID> moves a registered game for the pages too', () => {
    const old = registered(), now = folder('new', manifest('neon-run', 'Neon Run Moved'));
    fs.rmSync(old, { recursive: true, force: true });
    const env = { POF_GAME_ROOT_NEON_RUN: now };
    expect(resolveGame('neon-run', { env })).toMatchObject({ ok: true, data: { title: 'Neon Run Moved', engine: { root: now } } });
    expect(listGameSummaries({ env }).find((g) => g.id === 'neon-run')).toMatchObject({ root: now });
  });
});

describe('the last known title', () => {
  it('is kept for a game that cannot be read', () => {
    const old = registered();
    fs.rmSync(old, { recursive: true, force: true });
    expect(listGameSummaries().find((g) => g.id === 'neon-run')).toMatchObject({ title: 'Neon Run', problem: `folder ${old} is not on disk` });
  });

  it('is added to a table of before without losing a row, and filled on the next read', () => {
    const db = new Database(':memory:');
    db.exec("CREATE TABLE registered_games (id TEXT PRIMARY KEY, root TEXT NOT NULL, added_at TEXT NOT NULL); INSERT INTO registered_games VALUES ('neon-run', 'x', 't')");
    createRegisteredGamesTable(db); createRegisteredGamesTable(db);
    expect(listRegisteredRows(db)).toEqual([{ id: 'neon-run', root: 'x', added_at: 't', title: null }]);
    db.close();
    registered();
    getRegisteredGamesDb().exec('UPDATE registered_games SET title = NULL');
    resolveGame('neon-run');
    expect(row().title).toBe('Neon Run');
  });
});

describe('after a move nothing of the old folder is served', () => {
  it('the game root, a memoised read and a game file all follow', async () => {
    const old = registered(), now = folder('new');
    fs.writeFileSync(path.join(old, 'note.txt'), 'old words');
    fs.writeFileSync(path.join(now, 'note.txt'), 'new words');
    const memo = createFloorMemo();
    const read = async () => {
      // `resolveOnce` is kept for one read only, and the list of Poof's own area is keyed by a folder a move leaves alone.
      const res = await serveFloor('neon-run', 'note', z.string(), (game) => {
        const f = resolveOnce(game, 'note.txt');
        if (!f.ok) return found(null);
        dependOnFile(f.data.abs);
        return found(fs.readFileSync(f.data.abs, 'utf8'));
      }, { memo });
      return { data: (await res.json()).data, how: res.headers.get('Server-Timing') };
    };
    await read();
    expect(await read()).toMatchObject({ data: 'old words', how: expect.stringContaining('kept') });
    expect(moveGame({ id: 'neon-run', root: now, confirm: true }).ok).toBe(true);
    expect(await read()).toMatchObject({ data: 'new words', how: expect.stringContaining('built') });
    expect(gameRootFor('neon-run')).toBe(path.resolve(now));
    const file = resolveGameFile('neon-run', 'note.txt');
    expect(file.ok && fs.readFileSync(file.data.abs, 'utf8')).toBe('new words');
    expect(keptArea('neon-run').files).toEqual([]);
  });
});

describe('PATCH /api/games', () => {
  const call = (body: unknown, headers: Record<string, string> = {}) =>
    PATCH(new NextRequest('http://localhost:3001/api/games', { method: 'PATCH', body: JSON.stringify(body), headers: { host: 'localhost:3001', ...headers } }));
  const page = () => ({ 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'x-poof-gate': mintGateToken().token });

  it('refuses an agent, saying what to ask the owner and never to take another id', async () => {
    const old = registered(), now = folder('new');
    const res = await call({ id: 'neon-run', root: now, confirm: true });
    expect(res.status).toBe(403);
    const { error } = await res.json();
    expect(error).toContain('Only the owner');
    expect(error).toContain('keep the id');
    expect(row().root).toBe(old);
  });

  it('moves the game on a click of the page', async () => {
    registered(); const now = folder('new');
    const res = await call({ id: 'neon-run', root: now, confirm: true }, page());
    expect((await res.json()).data).toMatchObject({ moved: true, to: now });
    expect(row().root).toBe(now);
  });
});

describe('an agent asking about a game', () => {
  type Route = (req: NextRequest, ctx: { params: Promise<{ gameId: string }> }) => Promise<Response>;
  const ask = async (route: Route, gameId: string) => {
    const res = await route(new NextRequest(`http://localhost:3001/api/games/${gameId}/x`), { params: Promise.resolve({ gameId }) });
    return { status: res.status, error: (await res.json()).error as string };
  };

  it.each([['where', WHERE], ['records', RECORDS]])('%s tells an unknown game from one that cannot be reached', async (_name, route) => {
    const old = registered();
    fs.rmSync(old, { recursive: true, force: true });
    expect(await ask(route, 'neon-run')).toEqual({ status: 409, error: expect.stringMatching(/is registered, but Poof cannot read its folder.*keep the id/) });
    expect(await ask(route, 'nobody')).toEqual({ status: 404, error: expect.stringContaining('Unknown game: "nobody" is not a registered game') });
  });
});
