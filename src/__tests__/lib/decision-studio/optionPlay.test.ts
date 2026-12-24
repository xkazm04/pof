/**
 * The files of an option: what the owner can open and what is named with a reason, and the policy a model-written page
 * is served under. Route handlers on the per-worker test DB and file area.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/decision-studio/councilPort', () => ({
  startCouncilRun: vi.fn(), readCouncilRun: vi.fn(() => null), revealCouncilRun: vi.fn(), presetSeats: vi.fn(() => null), stopCouncilRun: vi.fn(),
}));

import { POST as explorationsPOST } from '@/app/api/games/[gameId]/studio/explorations/route';
import { POST as roundsPOST } from '@/app/api/games/[gameId]/studio/explorations/[id]/rounds/route';
import { GET as optionGET } from '@/app/api/games/[gameId]/studio/option/route';
import { GET as fileGET } from '@/app/api/games/[gameId]/studio/file/[...path]/route';
import { POST as submitPOST } from '@/app/api/games/[gameId]/studio/submit/route';
import { exploreRoot, roundDir } from '@/lib/decision-studio/fileArea';
import { buildExplorations } from '@/lib/floor/read/hall/explorations';
import { getDb } from '@/lib/db';
import { setMeta } from '@/lib/game-status/writes';
import type { FloorGame } from '@/lib/floor/read/game';
import type { Exploration } from '@/lib/decision-studio/types';

const GAME = 'gtai';
const BASE = `http://localhost/api/games/${GAME}/studio`;
const ctx = () => ({ params: Promise.resolve({ gameId: GAME }) });
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`${BASE}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', host: 'localhost', ...headers }, body: JSON.stringify(body) });
const data = async (r: Response) => ((await r.json()) as { data: Record<string, any> }).data; // eslint-disable-line @typescript-eslint/no-explicit-any

const LONG = `start ${'word '.repeat(3000)}end`;
let ex: Exploration;
let answer: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const prevToken = process.env.POF_OPERATOR_TOKEN;

beforeAll(async () => {
  delete process.env.POF_OPERATOR_TOKEN;
  const onboarded = setMeta(GAME, { pitch: 'A heist game.' });
  if (!onboarded.ok) throw new Error(onboarded.error);
  const opened = await data(await explorationsPOST(post('/explorations', { dimension: 'look.ui', question: 'Which menu?' }), ctx()));
  ex = opened.exploration as Exploration;
  const src = path.join(exploreRoot(GAME), '_incoming', `play-${process.pid}`);
  const files: Record<string, string> = {
    'spike/index.html': '<!doctype html><script src="app.js"></script>', 'spike/app.js': 'void 0', 'spike/game.wasm': 'x', 'spike/poster.png': 'p',
    'spike/assets/sprite.png': 'p', 'spike/hit.ogg': 's', 'spike/level.pck': 'x',
    'art/frames/one.png': 'p', 'art/two.svg': '<svg/>', 'art/walk.mp4': 'v', 'art/notes.md': '# Notes', 'art/rig.blend': 'b', 'art/page.html': '<p>', 'art/body.glb': 'g', 'art/.env': 'KEY=1',
  };
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true }); fs.writeFileSync(path.join(src, f), body); }
  const res = await roundsPOST(post(`/explorations/${ex.id}/rounds`, { direction: 'two takes', variants: [
    { kind: 'spike', summary: 'Runs', copyFrom: [path.join(src, 'spike')] },
    { kind: 'image', summary: 'Looks', body: LONG, copyFrom: [path.join(src, 'art')] },
  ] }), { params: Promise.resolve({ gameId: GAME, id: ex.id }) });
  expect(res.status).toBe(201);
  answer = await data(res);
  ex = answer.exploration as Exploration;
});

afterAll(() => {
  if (prevToken !== undefined) process.env.POF_OPERATOR_TOKEN = prevToken;
  for (const d of [path.join(exploreRoot(GAME), ex.id), path.join(exploreRoot(GAME), '_incoming', `play-${process.pid}`)]) fs.rmSync(d, { recursive: true, force: true });
});

const hallVariants = () => buildExplorations({ id: GAME, db: getDb() } as unknown as FloorGame).explorations.find((e) => e.id === ex.id)!.rounds[0].variants as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
const serve = (file: string, headers: Record<string, string> = {}, query = '') => {
  const segs = [ex.id, ex.rounds[0].id, ...file.split('/')];
  return fileGET(new NextRequest(`${BASE}/file/${segs.join('/')}${query}`, { headers: { host: 'localhost', ...headers } }), { params: Promise.resolve({ gameId: GAME, path: segs }) });
};

describe('what an option holds', () => {
  it('tells the agent which file of a folder was left out as a secret, and copies the rest', () => {
    expect(answer.leftOut).toEqual(['B/.env']);
    expect(fs.existsSync(path.join(exploreRoot(GAME), ex.id, ex.rounds[0].id, 'B', '.env'))).toBe(false);
  });

  it('tells the agent which files the owner will not see, and still adds the round', () => {
    expect(answer.notShown).toEqual([
      { option: 'B', file: 'B/page.html', why: expect.stringContaining('playable') },
      { option: 'B', file: 'B/rig.blend', why: 'Poof does not open .blend files.' },
    ]);
  });

  it('the Hall read carries the play page, every kind of media and only the start of a long text', () => {
    const [spike, art] = hallVariants();
    expect(spike.entry).toMatch(/\/A\/index\.html\?play=1$/);
    expect(spike.media.map((m: { path: string }) => m.path.split('/').slice(2).join('/'))).toEqual(['A/hit.ogg', 'A/poster.png', 'A/assets/sprite.png']);
    expect(art.media.map((m: { kind: string }) => m.kind).sort()).toEqual(['image', 'image', 'model', 'video-clip']);
    expect(art.body.length).toBeLessThanOrEqual(600);
    expect(art).toMatchObject({ longer: true, holds: 5, unshown: 2 });
    expect(art.entry).toBeUndefined();
  });

  it('the option read gives the whole text and names a file that is gone', async () => {
    const [, art] = hallVariants();
    fs.rmSync(path.join(roundDir(GAME, ex.id, ex.rounds[0].id), 'B', 'walk.mp4'));
    const got = await data(await optionGET(new NextRequest(`${BASE}/option?variant=${art.id}`), ctx()));
    expect(got.body).toBe(LONG.trim());
    expect(got.files.map((f: { kind: string }) => f.kind).sort()).toEqual(['model', 'picture', 'picture', 'text']);
    expect(got.unshown.map((u: { why: string }) => u.why)).toContain('The file is not there any more.');
    expect(JSON.stringify(got)).not.toContain('source');
    expect((await optionGET(new NextRequest(`${BASE}/option?variant=v-none`), ctx())).status).toBe(404);
  });
});

describe('the policy a page is served under', () => {
  const csp = async (r: Promise<Response>) => (await r).headers.get('content-security-policy') ?? '';

  it('allows a page its own folder and nothing else', async () => {
    const policy = await csp(serve('A/index.html'));
    expect(policy).toContain('sandbox allow-scripts;');
    expect(policy).not.toContain('allow-same-origin');
    expect(policy).toContain("default-src 'none'");
    const folder = `http://localhost/api/games/${GAME}/studio/file/${ex.id}/${ex.rounds[0].id}/A/`;
    expect(policy).toContain(`connect-src ${folder} data: blob:`);
    expect(policy).toContain("form-action 'none'");
    for (const part of policy.split('; ')) expect(part).not.toMatch(/ \*( |$)|https?:\/\/(?!localhost)/);
  });

  it('wraps a played or directly opened page in a frame that cannot leave the folder, never from a cache', async () => {
    for (const r of [await serve('A/index.html', {}, '?play=1'), await serve('A/index.html', { 'sec-fetch-dest': 'document' })]) {
      expect(r.headers.get('content-security-policy')).toContain(`frame-src http://localhost/api/games/${GAME}/studio/file/${ex.id}/`);
      expect(r.headers.get('cache-control')).toBe('no-store');
      expect(await r.text()).toContain('sandbox="allow-scripts"');
    }
  });

  it('serves engine parts with their type from inside a round, and an SVG without scripts', async () => {
    expect((await serve('A/game.wasm')).headers.get('content-type')).toBe('application/wasm');
    expect((await serve('A/hit.ogg')).headers.get('content-type')).toBe('audio/ogg');
    expect((await serve('A/level.pck')).status).toBe(200);
    expect(await csp(serve('B/two.svg'))).toBe("sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:");
    const stray = path.join(exploreRoot(GAME), `stray-${process.pid}.wasm`);
    fs.writeFileSync(stray, 'x');
    const r = await fileGET(new NextRequest(`${BASE}/file/x`), { params: Promise.resolve({ gameId: GAME, path: [path.basename(stray)] }) });
    fs.rmSync(stray);
    expect(r.status).toBe(400);
  });

  it('refuses every write from the opaque origin such a page has', async () => {
    const spike = { origin: 'null', host: 'localhost', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors' };
    expect((await explorationsPOST(post('/explorations', { dimension: 'look.art', question: 'q' }, spike), ctx())).status).toBe(403);
    expect((await roundsPOST(post(`/explorations/${ex.id}/rounds`, {}, spike), { params: Promise.resolve({ gameId: GAME, id: ex.id }) })).status).toBe(403);
    expect((await submitPOST(post('/submit', { explorationId: ex.id, verdicts: [] }, spike), ctx())).status).toBe(403);
  });
});
