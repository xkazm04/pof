/**
 * Which game a route is asked for (`routeGame`). An agent that mistypes an id is told which one it may mean, and one whose
 * game was moved is told to keep the id. Two of the routes did; the others, the agent's own door for writing among them,
 * answered a moved game with 404 and "folder ... is not on disk", which reads as: register it again, under a new id.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { getRegisteredGamesDb } from '@/lib/games/registered/registeredDb';
import { registerGame } from '@/lib/games/registered/registeredGames';

const API = 'src/app/api/games/[gameId]';
const ID = 'harbour-moved';
type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, unknown>> }) => Promise<Response>;

/** The routes that need the game's folder. The Floor Plan's own reads (`floor/`) answer in the page's words. */
const files = fs.globSync('**/route.ts', { cwd: API }).map((f) => f.replaceAll('\\', '/')).filter((f) => !f.startsWith('floor/'));
const asks = files.filter((f) => fs.readFileSync(path.join(API, f), 'utf8').includes('routeGame('));
const verbs = (f: string) => [...fs.readFileSync(path.join(API, f), 'utf8').matchAll(/^export async function (GET|POST)\(/gm)].map((m) => m[1]);
/** These ask for the owner's page token before they look at the game. */
const PAGE_ONLY = ['thoughts/route.ts'];

async function ask(file: string, verb: string, gameId: string): Promise<{ status: number; error: string }> {
  const mod = (await import(/* @vite-ignore */ path.resolve(API, file))) as Record<string, Handler>;
  const req = new NextRequest(`http://localhost:3001/api/games/${gameId}/x?path=a.png`, { method: verb, ...(verb === 'POST' ? { body: '{"op":"setMeta","paths":[]}' } : {}) });
  const res = await mod[verb](req, { params: Promise.resolve({ gameId, id: 't-1', path: ['a.png'] }) });
  return { status: res.status, error: ((await res.json()) as { error: string }).error };
}

beforeAll(() => {
  const root = makeTempDir('pof-route-game-');
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: ID, title: 'Harbour', engine: { kind: 'godot', version: '4.7' } }));
  expect(registerGame(root)).toMatchObject({ ok: true });
  fs.rmSync(root, { recursive: true, force: true });
});
afterAll(() => { getRegisteredGamesDb().prepare('DELETE FROM registered_games WHERE id = ?').run(ID); });

describe('the game a route is asked for', () => {
  it('is resolved in one place', () => {
    expect(files.filter((f) => /\bresolveGame\(/.test(fs.readFileSync(path.join(API, f), 'utf8')))).toEqual([]);
    expect(asks).toEqual(expect.arrayContaining(['status/write/route.ts', 'where/route.ts', 'records/route.ts', 'thoughts/[id]/route.ts', 'studio/route.ts', 'files/media/route.ts']));
  });

  it.each(asks.filter((f) => !PAGE_ONLY.includes(f)).flatMap((f) => verbs(f).map((v) => [v, f])))('%s %s: a moved game keeps its id, a mistyped one is named', async (verb, file) => {
    expect(await ask(file, verb, ID)).toEqual({ status: 409, error: expect.stringMatching(/is registered, but Poof cannot read its folder.*keep the id/) });
    expect(await ask(file, verb, 'harbor-moved')).toEqual({ status: 404, error: expect.stringContaining(`Did you mean "${ID}"?`) });
  });
});
