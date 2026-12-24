/**
 * The Studio routes, called as handlers with a `NextRequest` (the game-status `routes.test.ts` pattern), on the
 * built-in game `gtai` against the per-worker test DB. The council runner is mocked at `councilPort`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/decision-studio/councilPort', () => ({
  startCouncilRun: vi.fn(), readCouncilRun: vi.fn(() => null), revealCouncilRun: vi.fn(), presetSeats: vi.fn(() => null),
}));

import { GET as studioGET } from '@/app/api/games/[gameId]/studio/route';
import { POST as explorationsPOST } from '@/app/api/games/[gameId]/studio/explorations/route';
import { POST as roundsPOST } from '@/app/api/games/[gameId]/studio/explorations/[id]/rounds/route';
import { POST as submitPOST } from '@/app/api/games/[gameId]/studio/submit/route';
import { GET as fileGET } from '@/app/api/games/[gameId]/studio/file/route';
import { GET as filePathGET } from '@/app/api/games/[gameId]/studio/file/[...path]/route';
import { GET as requestsGET, POST as requestsPOST } from '@/app/api/games/[gameId]/studio/requests/route';
import { GET as answersGET } from '@/app/api/games/[gameId]/studio/answers/route';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { setMeta } from '@/lib/game-status/writes';
import { mintGateToken } from '@/lib/voice/gate';
import { exploreRoot } from '@/lib/decision-studio/fileArea';
import type { Exploration } from '@/lib/decision-studio/types';

const GAME = 'gtai';
const BASE = `http://localhost/api/games/${GAME}/studio`;
const BROWSER = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
const ctx = (gameId = GAME) => ({ params: Promise.resolve({ gameId }) });
type Env = { success: boolean; data?: Record<string, unknown>; error?: string };
const json = async (r: Response) => (await r.json()) as Env;
const req = (url: string, body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`${BASE}${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

let tmpSrc: string;
let outside: string;
let ex: Exploration;
let linked = false;
/** Exploration ids this file opened; their folders are removed afterwards. */
const openedIds: string[] = [];
const prevToken = process.env.POF_OPERATOR_TOKEN;

beforeAll(async () => {
  delete process.env.POF_OPERATOR_TOKEN;
  const area = exploreRoot(GAME);
  tmpSrc = path.join(area, '_incoming', `routes-${process.pid}-${Date.now().toString(36)}`);
  fs.mkdirSync(tmpSrc, { recursive: true });
  fs.writeFileSync(path.join(tmpSrc, 'index.html'), '<!doctype html><script>parent.document</script>');
  fs.writeFileSync(path.join(tmpSrc, 'app.js'), 'void 0;');
  outside = fs.mkdtempSync(path.join(path.dirname(path.dirname(area)), 'ds-out-'));
  fs.writeFileSync(path.join(outside, 'secret.png'), 'png');
  try {
    fs.symlinkSync(outside, path.join(area, `link-${process.pid}`), 'junction');
    linked = true;
  } catch { linked = false; }
  const r = setMeta(GAME, { pitch: 'A heist game in a riso city.' });
  if (!r.ok) throw new Error(r.error);
});

afterAll(() => {
  if (prevToken !== undefined) process.env.POF_OPERATOR_TOKEN = prevToken;
  try { fs.rmSync(path.join(exploreRoot(GAME), `link-${process.pid}`), { recursive: true, force: true }); } catch { /* best effort */ }
  fs.rmSync(outside, { recursive: true, force: true });
  fs.rmSync(tmpSrc, { recursive: true, force: true });
  for (const id of openedIds) fs.rmSync(path.join(exploreRoot(GAME), id), { recursive: true, force: true });
});

describe('studio routes', () => {
  it('opens an exploration and adds a spike round through copyFrom; GET lists it', async () => {
    expect((await explorationsPOST(req('/explorations', { dimension: 'look.art', question: 'q' }, { origin: 'https://evil.example' }), ctx())).status).toBe(403);
    expect((await explorationsPOST(req('/explorations', { dimension: 'look.art', question: 'q' }), ctx('ds-not-registered'))).status).toBe(404);
    const o = await explorationsPOST(req('/explorations', { dimension: 'look.art', question: 'Which style?' }), ctx());
    expect(o.status).toBe(201);
    const opened = (await json(o)).data?.exploration as Exploration;
    openedIds.push(opened.id);
    const r = await roundsPOST(req(`/explorations/${opened.id}/rounds`, {
      direction: 'Two looks',
      variants: [{ kind: 'spike', summary: 'Riso halftone', copyFrom: [tmpSrc] }, { kind: 'text', summary: 'Flat ink' }],
    }), { params: Promise.resolve({ gameId: GAME, id: opened.id }) });
    expect(r.status).toBe(201);
    ex = (await json(r)).data?.exploration as Exploration;
    expect(ex.rounds[0].variants[0].files).toEqual(['A/index.html', 'A/app.js']);
    const list = await json(await studioGET(req(''), ctx()));
    expect(list.data).toMatchObject({ format: 'pof.studio/1', gameId: GAME });
    expect((list.data?.explorations as Exploration[]).some((e) => e.id === ex.id)).toBe(true);
  });

  it('serves a spike page with the sandbox CSP and nosniff, by ?path= and by the path form', async () => {
    const rel = `${ex.id}/${ex.rounds[0].id}/A/index.html`;
    const r = await fileGET(req(`/file?path=${encodeURIComponent(rel)}`), ctx());
    expect(r.status).toBe(200);
    expect(r.headers.get('content-security-policy')).toMatch(/^sandbox allow-scripts; default-src 'none';/);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-type')).toMatch(/^text\/html/);
    const js = await filePathGET(req(`/file/${ex.id}/${ex.rounds[0].id}/A/app.js`), { params: Promise.resolve({ gameId: GAME, path: [ex.id, ex.rounds[0].id, 'A', 'app.js'] }) });
    expect(js.status).toBe(200);
    expect(js.headers.get('content-security-policy')).toMatch(/^sandbox allow-scripts; default-src 'none';/);
  });

  it('a clip can be scrubbed: a range is answered as that range, by both forms', async () => {
    const rel = `${ex.id}/${ex.rounds[0].id}/A/app.js`;
    const size = fs.statSync(path.join(exploreRoot(GAME), ...rel.split('/'))).size;
    const range = { range: 'bytes=1-3' };
    for (const r of [
      await fileGET(req(`/file?path=${encodeURIComponent(rel)}`, undefined, range), ctx()),
      await filePathGET(req(`/file/${rel}`, undefined, range), { params: Promise.resolve({ gameId: GAME, path: rel.split('/') }) }),
    ]) {
      expect(r.status).toBe(206);
      expect(r.headers.get('content-range')).toBe(`bytes 1-3/${size}`);
      expect(await r.text()).toBe('oid');
      expect(r.headers.get('content-security-policy')).toMatch(/^sandbox allow-scripts; default-src 'none';/);
    }
    expect((await fileGET(req(`/file?path=${encodeURIComponent(rel)}`, undefined, { range: `bytes=${size}-` }), ctx())).status).toBe(416);
  });

  it('refuses "..", an absolute path, and a link that escapes the area', async () => {
    for (const p of ['../x.png', `${ex.id}/../../x.png`, '..\\x.png']) {
      expect((await fileGET(req(`/file?path=${encodeURIComponent(p)}`), ctx())).status, p).toBe(400);
    }
    for (const p of [path.join(outside, 'secret.png'), '/etc/passwd.png', 'C:/x.png', '\\\\server\\share\\x.png']) {
      const r = await fileGET(req(`/file?path=${encodeURIComponent(p)}`), ctx());
      expect(r.status, p).toBe(400);
    }
    expect((await filePathGET(req('/file/x'), { params: Promise.resolve({ gameId: GAME, path: ['..', 'x.png'] }) })).status).toBe(400);
    expect((await fileGET(req('/file?path=nope%2Fmissing.png'), ctx())).status).toBe(404);
    expect((await fileGET(req('/file'), ctx())).status).toBe(400);
    // A junction needs no privilege on Windows, so there the escape case always runs.
    if (process.platform === 'win32') expect(linked).toBe(true);
    if (linked) {
      const r = await fileGET(req(`/file?path=${encodeURIComponent(`link-${process.pid}/secret.png`)}`), ctx());
      expect(r.status).toBe(400);
      expect((await json(r)).error).toMatch(/through a link/);
    }
  });

  it('submit is human gated; with the page token a pick lands', async () => {
    const body = { explorationId: ex.id, pickVariantId: ex.rounds[0].variants[1].id, verdicts: [] };
    const noGate = await submitPOST(req('/submit', body), ctx());
    expect(noGate.status).toBe(403);
    expect((await json(noGate)).error).toMatch(/Decision Studio/);
    const r = await submitPOST(req('/submit', body, { ...BROWSER, [STATUS_GATE_HEADER]: mintGateToken().token }), ctx());
    expect(r.status).toBe(200);
    const d = (await json(r)).data as { inboxId?: string; exploration: Exploration };
    expect(d.inboxId).toBeTruthy();
    expect(d.exploration.state).toBe('picked');
  });

  it('requests: more without a preset queues one; the agent settles it once', async () => {
    const o = await json(await explorationsPOST(req('/explorations', { dimension: 'look.theme', question: 'Palette?' }), ctx()));
    const opened = o.data?.exploration as Exploration;
    openedIds.push(opened.id);
    await roundsPOST(req(`/explorations/${opened.id}/rounds`, { direction: 'd', variants: [{ kind: 'text', summary: 'Warm' }] }),
      { params: Promise.resolve({ gameId: GAME, id: opened.id }) });
    const s = await json(await submitPOST(req('/submit', { explorationId: opened.id, verdicts: [], more: { direction: 'Cooler' } },
      { ...BROWSER, [STATUS_GATE_HEADER]: mintGateToken().token }), ctx()));
    const id = s.data?.requestId as string;
    expect(id).toBeTruthy();
    const pending = (await json(await requestsGET(req('/requests'), ctx()))).data?.requests as { id: string }[];
    expect(pending.some((x) => x.id === id)).toBe(true);
    expect((await requestsGET(req('/requests?state=bogus'), ctx())).status).toBe(400);
    expect((await requestsPOST(req('/requests', { id, state: 'done' }, { origin: 'https://evil.example' }), ctx())).status).toBe(403);
    expect((await requestsPOST(req('/requests', { id, state: 'done', note: 'added round 2' }), ctx())).status).toBe(200);
    expect((await requestsPOST(req('/requests', { id, state: 'done' }), ctx())).status).toBe(409);
  });

  it('recommended round-trips through the rounds POST and the studio GET; answers returns what changed since a time', async () => {
    const o = await json(await explorationsPOST(req('/explorations', { dimension: 'play.loop', question: 'Which loop?' }), ctx()));
    const opened = o.data?.exploration as Exploration;
    openedIds.push(opened.id);
    const r = await roundsPOST(req(`/explorations/${opened.id}/rounds`, {
      direction: 'Two loops', variants: [{ kind: 'text', summary: 'Heist then hide' }, { kind: 'text', summary: 'Heist then chase', recommended: true }],
    }), { params: Promise.resolve({ gameId: GAME, id: opened.id }) });
    expect(r.status).toBe(201);
    const list = await json(await studioGET(req(''), ctx()));
    const got = (list.data?.explorations as Exploration[]).find((e) => e.id === opened.id) as Exploration;
    expect(got.rounds[0].variants.map((v) => v.recommended ?? false)).toEqual([false, true]);

    const before = new Date(Date.now() - 1).toISOString();
    const pick = got.rounds[0].variants[1].id;
    const s = await submitPOST(req('/submit', { explorationId: opened.id, pickVariantId: pick, verdicts: [], note: 'more neon' },
      { ...BROWSER, [STATUS_GATE_HEADER]: mintGateToken().token }), ctx());
    expect(s.status).toBe(200);
    const a = await answersGET(req(`/answers?since=${encodeURIComponent(before)}`), ctx());
    expect(a.status).toBe(200);
    const data = (await json(a)).data as { next?: string; answers: { explorationId: string; ownerNote?: string; picked?: { label: string } }[] };
    const mine = data.answers.find((x) => x.explorationId === opened.id);
    expect(mine).toMatchObject({ ownerNote: 'more neon', picked: { label: 'B' } });
    expect(data.next).toBeTruthy();
    const after = (await json(await answersGET(req(`/answers?since=${encodeURIComponent(data.next as string)}`), ctx()))).data as { answers: unknown[] };
    expect(after.answers).toEqual([]);
    expect((await answersGET(req('/answers?since=not-a-time'), ctx())).status).toBe(400);
    expect((await answersGET(req('/answers'), ctx('ds-not-registered'))).status).toBe(404);
  });
});
