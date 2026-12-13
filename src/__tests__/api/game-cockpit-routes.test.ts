/**
 * The Cockpit data routes (spark game-cockpit): nights, night page, night media, night verdicts, art, art media, where,
 * plus the decisions board's "folder not yet on disk" answer. Fixtures are temp dirs named through the env overrides.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as nightsGET } from '@/app/api/games/[gameId]/nights/route';
import { GET as pageGET } from '@/app/api/games/[gameId]/nights/[night]/route';
import { GET as nightMediaGET } from '@/app/api/games/[gameId]/nights/[night]/media/route';
import { POST as verdictsPOST } from '@/app/api/games/[gameId]/nights/[night]/verdicts/route';
import { GET as artGET, POST as artPOST } from '@/app/api/games/[gameId]/art/route';
import { GET as artMediaGET } from '@/app/api/games/[gameId]/art/media/route';
import { GET as whereGET } from '@/app/api/games/[gameId]/where/route';
import { GET as decisionsGET } from '@/app/api/games/[gameId]/decisions/route';
import { makeNightsFixture, PNG, type NightsFixture } from '@/__tests__/games/nights/nightsFixture';
import { GATE_HEADER, mintGateToken } from '@/lib/voice/gate';

const KEYS = ['POF_GAME_NIGHTS_GTAI', 'POF_GAME_STUDIO_PAGE_GTAI','POF_GAME_ART_GTAI', 'POF_GAME_ROOT_GTAI', 'POF_GAME_DECISIONS_GTAI', 'POF_OPERATOR_TOKEN'] as const;
const saved: Partial<Record<(typeof KEYS)[number], string | undefined>> = {};
let fx: NightsFixture;

type Body = { success: boolean; data?: Record<string, unknown> & { [k: string]: unknown }; error?: string };
const json = async (r: Response) => (await r.json()) as Body;
const g = (gameId: string) => ({ params: Promise.resolve({ gameId }) });
const gn = (gameId: string, night: string) => ({ params: Promise.resolve({ gameId, night }) });
const get = (url: string, headers: Record<string, string> = {}) => new NextRequest(`http://localhost${url}`, { headers });
// A room page's click: browser fetch metadata + the page's human-gate token (fleet DECISION 2026-11-03).
const ROOM = () => ({ 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [GATE_HEADER]: mintGateToken().token });
const post = (url: string, body: unknown, headers: Record<string, string> = {}, gate = true) =>
  new NextRequest(`http://localhost${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(gate ? ROOM() : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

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
  delete process.env.POF_OPERATOR_TOKEN;
});
afterEach(() => {
  fx.cleanup();
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

describe('nights routes', () => {
  it('lists nights; an unknown game is 404; a game without nights is configured:false', async () => {
    const r = await json(await nightsGET(get('/api/games/gtai/nights'), g('gtai')));
    expect(r.success).toBe(true);
    expect((r.data?.nights as Array<{ night: string }>).map((n) => n.night)).toEqual(['n12', 'n7', 'n3']);
    expect((await nightsGET(get('/api/games/nope/nights'), g('nope'))).status).toBe(404);
    expect((await json(await nightsGET(get('/api/games/pof/nights'), g('pof')))).data).toMatchObject({ configured: false });
  });

  it('serves a page; a path-like night is 400 and an unknown one 404', async () => {
    const r = await json(await pageGET(get('/api/games/gtai/nights/n7'), gn('gtai', 'n7')));
    expect(r.data).toMatchObject({ night: 'n7', title: 'Night n7: 2 lanes' });
    expect((await pageGET(get('/x'), gn('gtai', '..'))).status).toBe(400);
    expect((await pageGET(get('/x'), gn('gtai', 'n99'))).status).toBe(404);
    expect((await pageGET(get('/x'), gn('pof', 'n7'))).status).toBe(404);
  });

  it('the Studio page is night studio: listed first once it exists, served, and takes verdicts', async () => {
    expect((await pageGET(get('/x'), gn('gtai', 'studio'))).status).toBe(200); // no page yet: 200 with the reason
    const pageDir = path.join(fx.env.POF_GAME_STUDIO_PAGE_GTAI, 'page-draft');
    fs.mkdirSync(pageDir, { recursive: true });
    fs.writeFileSync(path.join(pageDir, 'lanes.json'), JSON.stringify({ schema: 'gtai.night-page/1', night: 'studio', lanes: [{ id: 'boss-intro', name: 'Boss intro', verdict: 'reads', got: [], weak: [], calls: [['Keep it?', 'Keep.']], media: [] }] }));
    const list = await json(await nightsGET(get('/api/games/gtai/nights'), g('gtai')));
    expect((list.data?.nights as Array<{ night: string }>).map((n) => n.night)).toEqual(['studio', 'n12', 'n7', 'n3']);
    expect((await json(await pageGET(get('/x'), gn('gtai', 'studio')))).data).toMatchObject({ night: 'studio', lanes: [{ id: 'boss-intro' }] });
    const v = await verdictsPOST(post('/api/games/gtai/nights/studio/verdicts', { calls: [{ key: 'boss-intro#0', choice: 'yes' }] }), gn('gtai', 'studio'));
    expect(v.status).toBe(200);
    expect((await pageGET(get('/x'), gn('pof', 'studio'))).status).toBe(404);
  });

  it('streams listed media with its type and honours a byte range', async () => {
    const img = await nightMediaGET(get('/api/games/gtai/nights/n7/media?lane=alpha&n=0'), gn('gtai', 'n7'));
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/jpeg'); // the v/ copy, not the src
    const clip = await nightMediaGET(get('/api/games/gtai/nights/n7/media?lane=alpha&n=1', { range: 'bytes=0-9' }), gn('gtai', 'n7'));
    expect(clip.status).toBe(206);
    expect(clip.headers.get('content-type')).toBe('video/mp4');
    expect((await clip.arrayBuffer()).byteLength).toBe(10);
    expect((await nightMediaGET(get('/x?lane=alpha'), gn('gtai', 'n7'))).status).toBe(400);
    expect((await nightMediaGET(get('/x?lane=alpha&n=2'), gn('gtai', 'n7'))).status).toBe(404);
  });

  it('records verdicts and answers the merged file', async () => {
    const r = await verdictsPOST(post('/api/games/gtai/nights/n7/verdicts', { calls: [{ key: 'alpha#0', choice: 'yes' }] }), gn('gtai', 'n7'));
    expect(r.status).toBe(200);
    expect((await json(r)).data).toMatchObject({ schema: 'gtai.night-verdicts/1', night: 'n7', calls: [{ key: 'alpha#0', choice: 'yes', question: 'Keep the crown gag?' }] });
  });

  it('refuses before use: non-object body, bad enum, cross-site request, missing operator token', async () => {
    const url = '/api/games/gtai/nights/n7/verdicts';
    expect((await verdictsPOST(post(url, '[1]'), gn('gtai', 'n7'))).status).toBe(400);
    expect((await verdictsPOST(post(url, 'not json'), gn('gtai', 'n7'))).status).toBe(400);
    expect((await verdictsPOST(post(url, { calls: [{ key: 'alpha#0', choice: 'sure' }] }), gn('gtai', 'n7'))).status).toBe(400);
    expect((await verdictsPOST(post(url, { calls: [] }), gn('gtai', '../n7'))).status).toBe(400);
    const cross = await verdictsPOST(post(url, { calls: [{ key: 'alpha#0', choice: 'yes' }] }, { origin: 'http://evil.example', host: 'localhost' }), gn('gtai', 'n7'));
    expect(cross.status).toBe(403);
    // The human gate: an agent's fetch (no room token, no browser metadata) records nothing.
    const agent = await verdictsPOST(post(url, { calls: [{ key: 'alpha#0', choice: 'yes' }] }, {}, false), gn('gtai', 'n7'));
    expect(agent.status).toBe(403);
    expect((await json(agent)).error).toContain('Night room');
    const artAgent = await artPOST(post('/api/games/gtai/art', { round: 'r1', verdicts: [{ id: 'r1__a', verdict: 'keep' }] }, {}, false), g('gtai'));
    expect(artAgent.status).toBe(403);
    process.env.POF_OPERATOR_TOKEN = 'secret-token';
    expect((await verdictsPOST(post(url, { calls: [{ key: 'alpha#0', choice: 'yes' }] }), gn('gtai', 'n7'))).status).toBe(401);
    expect(fs.existsSync(path.join(fx.page('n7'), 'verdicts.json'))).toBe(false);
  });
});

describe('art routes', () => {
  it('board, round, media and a verdict POST', async () => {
    const board = await json(await artGET(get('/api/games/gtai/art'), g('gtai')));
    expect(board.data).toMatchObject({ configured: true, rounds: [{ round: 'r1', images: 1, judged: 0 }] });
    const round = await json(await artGET(get('/api/games/gtai/art?round=r1'), g('gtai')));
    expect(round.data?.images).toEqual([{ id: 'r1__a', image: 'a', url: '/api/games/gtai/art/media?round=r1&image=a' }]);
    expect((await artGET(get('/api/games/gtai/art?round=..'), g('gtai'))).status).toBe(400);
    expect((await artGET(get('/api/games/gtai/art?round=zz'), g('gtai'))).status).toBe(404);
    const media = await artMediaGET(get('/api/games/gtai/art/media?round=r1&image=a'), g('gtai'));
    expect(media.headers.get('content-type')).toBe('image/png');
    expect((await artMediaGET(get('/api/games/gtai/art/media?round=r1&image=..%2Fx'), g('gtai'))).status).toBe(400);
    const saved1 = await json(await artPOST(post('/api/games/gtai/art', { round: 'r1', verdicts: [{ id: 'r1__a', verdict: 'keep' }] }), g('gtai')));
    expect(saved1.data?.images).toEqual([expect.objectContaining({ id: 'r1__a', verdict: 'keep' })]);
    expect((await artPOST(post('/api/games/gtai/art', '"x"'), g('gtai'))).status).toBe(400);
    expect((await artPOST(post('/api/games/gtai/art', { round: '../r1', verdicts: [] }), g('gtai'))).status).toBe(400);
    expect((await artPOST(post('/api/games/gtai/art', { round: 'r1', verdicts: [{ id: 'r1__a', verdict: 'meh' }] }), g('gtai'))).status).toBe(400);
    expect((await artPOST(post('/api/games/gtai/art', { round: 'r1', verdicts: [{ id: 'r1__a', verdict: 'keep' }] }, { origin: 'http://evil.example', host: 'localhost' }), g('gtai'))).status).toBe(403);
    expect((await json(await artGET(get('/api/games/pof/art'), g('pof')))).data).toMatchObject({ configured: false });
  });
});

describe('where + decisions', () => {
  it('where answers 200 with each failure named', async () => {
    const r = await json(await whereGET(get('/api/games/gtai/where'), g('gtai')));
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ gameId: 'gtai', openDecisions: 0, artUnjudged: 1, lastNight: { night: 'n12' } });
    expect(r.data?.main).toBeUndefined();
    expect(r.data?.problems).toEqual([expect.stringContaining('git log main')]);
    expect((await whereGET(get('/x'), g('nope'))).status).toBe(404);
  });

  it('a declared decision folder not yet on disk is a configured, empty board', async () => {
    const r = await json(await decisionsGET(get('/api/games/gtai/decisions'), g('gtai')));
    expect(r.data).toMatchObject({ configured: true, open: [], answered: [], problems: [] });
  });
});
