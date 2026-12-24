/** The art board of a game (rounds, one round, a picture) and "where it stands". Fixtures are temp folders named through the env overrides. */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import * as artRoute from '@/app/api/games/[gameId]/art/route';
import { GET as artGET } from '@/app/api/games/[gameId]/art/route';
import { GET as artMediaGET } from '@/app/api/games/[gameId]/art/media/route';
import { GET as whereGET } from '@/app/api/games/[gameId]/where/route';
import { makeNightsFixture, PNG, type NightsFixture } from '@/__tests__/games/nights/nightsFixture';

const KEYS = ['POF_GAME_NIGHTS_GTAI', 'POF_GAME_STUDIO_PAGE_GTAI','POF_GAME_ART_GTAI', 'POF_GAME_ROOT_GTAI', 'POF_GAME_DECISIONS_GTAI'] as const;
const saved: Partial<Record<(typeof KEYS)[number], string | undefined>> = {};
let fx: NightsFixture;

type Body = { success: boolean; data?: Record<string, unknown> & { [k: string]: unknown }; error?: string };
const json = async (r: Response) => (await r.json()) as Body;
const g = (gameId: string) => ({ params: Promise.resolve({ gameId }) });
const get = (url: string, headers: Record<string, string> = {}) => new NextRequest(`http://localhost${url}`, { headers });
beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  fx = makeNightsFixture();
  const art = path.join(fx.base, 'art');
  fs.mkdirSync(path.join(art, 'r1'), { recursive: true });
  fs.writeFileSync(path.join(art, 'r1', 'a.png'), PNG);
  process.env.POF_GAME_NIGHTS_GTAI = fx.glob;
  process.env.POF_GAME_STUDIO_PAGE_GTAI = fx.env.POF_GAME_STUDIO_PAGE_GTAI;
  process.env.POF_GAME_ART_GTAI = art;
  process.env.POF_GAME_ROOT_GTAI = path.join(fx.base, 'other'); // a folder, not a git repo: git fails honestly
  process.env.POF_GAME_DECISIONS_GTAI = path.join(fx.base, 'decisions-not-yet');
});
afterEach(() => {
  fx.cleanup();
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

describe('art routes', () => {
  it('board, round and media; nothing writes', async () => {
    const board = await json(await artGET(get('/api/games/gtai/art'), g('gtai')));
    expect(board.data).toMatchObject({ configured: true, rounds: [{ round: 'r1', images: 1 }] });
    const round = await json(await artGET(get('/api/games/gtai/art?round=r1'), g('gtai')));
    expect(round.data?.images).toEqual([{ id: 'r1__a', image: 'a', url: '/api/games/gtai/art/media?round=r1&image=a' }]);
    expect((await artGET(get('/api/games/gtai/art?round=..'), g('gtai'))).status).toBe(400);
    expect((await artGET(get('/api/games/gtai/art?round=zz'), g('gtai'))).status).toBe(404);
    const media = await artMediaGET(get('/api/games/gtai/art/media?round=r1&image=a'), g('gtai'));
    expect(media.headers.get('content-type')).toBe('image/png');
    expect((await artMediaGET(get('/api/games/gtai/art/media?round=r1&image=..%2Fx'), g('gtai'))).status).toBe(400);
    // The framework answers 405 to a method the route does not export.
    expect(Object.keys(artRoute)).toEqual(['GET']);
    expect((await json(await artGET(get('/api/games/pof/art'), g('pof')))).data).toMatchObject({ configured: false });
  });
});

describe('where it stands', () => {
  it('where answers 200 with each failure named', async () => {
    const r = await json(await whereGET(get('/api/games/gtai/where'), g('gtai')));
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ gameId: 'gtai', openDecisions: 0, lastNight: { night: 'n12' } });
    expect(r.data?.main).toBeUndefined();
    expect(r.data?.problems).toEqual([expect.stringContaining('git log main')]);
    expect((await whereGET(get('/x'), g('nope'))).status).toBe(404);
  });
});
