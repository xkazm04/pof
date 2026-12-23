/**
 * The thoughts routes (`.../thoughts`, `.../thoughts/[id]/{review,cancel,resume}`) and the agent's three status write
 * ops (`submitPart`, `thoughtProgress`, `setRecipe`), called as handlers with a `NextRequest` (the `routes.test.ts`
 * pattern, built-in game `gtai`, the per-worker test DB). The runner is a double that refuses like its stub: the
 * store write must stand and the answer carry `runner`. `recipes.ts` is a double with no game recipe.
 */
import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const runner = vi.hoisted(() => ({ calls: [] as unknown[][], stop: { ok: true, data: { stopped: true } } as { ok: boolean; error?: string; data?: unknown } }));
vi.mock('@/lib/dispatch/runner', () => ({
  startThought: (...a: unknown[]) => { runner.calls.push(['start', ...a]); return { ok: false, error: 'the thought runner is not built yet' }; },
  continueThought: (...a: unknown[]) => { runner.calls.push(['continue', ...a]); return { ok: false, error: 'the thought runner is not built yet' }; },
  stopThought: async (...a: unknown[]) => { runner.calls.push(['stop', ...a]); return runner.stop; },
}));
vi.mock('@/lib/dispatch/recipes', () => ({
  defaultRecipe: () => null,
  gameRecipe: () => null,
  saveGameRecipe: () => ({ ok: true, data: { path: 'poof/recipes/quest.json' } }),
}));

import { POST as createPOST } from '@/app/api/games/[gameId]/thoughts/route';
import { POST as reviewPOST } from '@/app/api/games/[gameId]/thoughts/[id]/review/route';
import { POST as cancelPOST } from '@/app/api/games/[gameId]/thoughts/[id]/cancel/route';
import { POST as resumePOST } from '@/app/api/games/[gameId]/thoughts/[id]/resume/route';
import { POST as writePOST } from '@/app/api/games/[gameId]/status/write/route';
import { GET as statusGET } from '@/app/api/games/[gameId]/status/route';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { getThought, patchThought } from '@/lib/dispatch/thoughtStore';
import { mintGateToken } from '@/lib/voice/gate';
import { pofMcpConfigPath } from '@/lib/dispatch/pofMcpConfig';

const GAME = 'gtai';
const BROWSER = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
const gated = () => ({ ...BROWSER, [STATUS_GATE_HEADER]: mintGateToken().token });
const ctx = (id?: string) => ({ params: Promise.resolve(id ? { gameId: GAME, id } : { gameId: GAME }) }) as never;
const req = (url: string, body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost/api/games/${GAME}${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', host: 'localhost:3007', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
type Env = { success: boolean; data?: Record<string, unknown>; error?: string };
const json = async (r: Response) => (await r.json()) as Env;

const prevToken = process.env.POF_OPERATOR_TOKEN;
beforeAll(() => { delete process.env.POF_OPERATOR_TOKEN; });
afterAll(() => { if (prevToken !== undefined) process.env.POF_OPERATOR_TOKEN = prevToken; });

const recipe = {
  format: 'pof.recipe/1', kind: 'quest', title: 'A quest', room: 'story',
  parts: [{ id: 'beats', title: 'Beats', gate: 'review', produces: [{ id: 'outline', label: 'Outline', type: 'text' }] }],
  apply: { gates: [] },
};

describe('thoughts routes', () => {
  let id = '';

  it('create needs the page token; with it the thought lands and a refusing runner is reported, not fatal', async () => {
    expect((await createPOST(req('/thoughts', { kind: 'quest', text: 'A heist' }), ctx())).status).toBe(403);
    expect((await createPOST(req('/thoughts', { kind: 'quest', text: 'A heist' }, BROWSER), ctx())).status).toBe(403);
    expect((await createPOST(req('/thoughts', { kind: 'nope', text: '' }, gated()), ctx())).status).toBe(400);
    const r = await createPOST(req('/thoughts', { kind: 'quest', text: 'A heist on the lantern market', worker: 'poof' }, gated()), ctx());
    expect(r.status).toBe(200);
    const body = await json(r);
    id = (body.data?.thought as { id: string }).id;
    expect(id).toMatch(/^t-[0-9a-f]{8}$/);
    expect(body.data).toMatchObject({ runner: 'the thought runner is not built yet', thought: { state: 'running', parts: [{ id: 'fit' }] } });
    expect(runner.calls.at(-1)).toEqual(['start', GAME, id]);
    // The run's tools call back to the address the owner sent it from.
    expect(JSON.parse(fs.readFileSync(pofMcpConfigPath(), 'utf8')).mcpServers['pof-mcp'].env.POF_APP_ORIGIN).toBe('http://localhost:3007');
    const snap = await json(await statusGET(req('/status'), ctx()));
    expect((snap.data?.thoughts as { id: string }[]).map((t) => t.id)).toContain(id);
    expect((snap.data?.work as { thoughtId?: string }[]).some((w) => w.thoughtId === id)).toBe(true);
  });

  it('the agent writes through the status write door: setRecipe, thoughtProgress, submitPart', async () => {
    const early = await writePOST(req('/status/write', { op: 'submitPart', thoughtId: id, partIndex: 0, items: [{ id: 'recipe', label: 'Recipe for this game', type: 'text', text: 'x' }] }), ctx());
    expect(early.status).toBe(409);
    expect((await writePOST(req('/status/write', { op: 'setRecipe', thoughtId: id, recipe }), ctx())).status).toBe(200);
    expect((await writePOST(req('/status/write', { op: 'thoughtProgress', thoughtId: id, note: 'Reading the game' }), ctx())).status).toBe(200);
    const s = await writePOST(req('/status/write', { op: 'submitPart', thoughtId: id, partIndex: 0, items: [{ id: 'recipe', label: 'Recipe for this game', type: 'text', text: 'x' }] }), ctx());
    expect(s.status).toBe(200);
    expect((await json(s)).data).toMatchObject({ next: 'wait', thought: { state: 'review' } });
  });

  it('review: gate, missing note 400, wrong part 409, approve continues the runner', async () => {
    expect((await reviewPOST(req(`/thoughts/${id}/review`, { action: 'approve', partIndex: 0 }), ctx(id))).status).toBe(403);
    expect((await reviewPOST(req(`/thoughts/${id}/review`, { action: 'send-back', partIndex: 0 }, gated()), ctx(id))).status).toBe(400);
    expect((await reviewPOST(req(`/thoughts/${id}/review`, { action: 'approve', partIndex: 1 }, gated()), ctx(id))).status).toBe(409);
    const r = await reviewPOST(req(`/thoughts/${id}/review`, { action: 'approve', partIndex: 0 }, gated()), ctx(id));
    expect(r.status).toBe(200);
    expect((await json(r)).data).toMatchObject({ next: 'continue', runner: 'the thought runner is not built yet', thought: { partIndex: 1 } });
    expect(runner.calls.at(-1)).toEqual(['continue', GAME, id, 'approved']);
  });

  it('resume only a stuck or interrupted thought; cancel stops the runner first, then cancels', async () => {
    expect((await resumePOST(req(`/thoughts/${id}/resume`, {}, gated()), ctx(id))).status).toBe(409);
    expect(patchThought(GAME, id, { state: 'interrupted', reason: 'the server restarted' }).ok).toBe(true);
    const res = await resumePOST(req(`/thoughts/${id}/resume`, {}, gated()), ctx(id));
    expect(res.status).toBe(200);
    expect(runner.calls.at(-1)).toEqual(['continue', GAME, id, 'resume']);
    expect((await cancelPOST(req(`/thoughts/${id}/cancel`, {}), ctx(id))).status).toBe(403);
    // A merge that has begun can not be stopped: the thought is not called cancelled.
    const could = runner.stop;
    runner.stop = { ok: false, error: 'the thought is being merged into the game now' };
    const late = await cancelPOST(req(`/thoughts/${id}/cancel`, {}, gated()), ctx(id));
    expect([late.status, (await json(late)).error]).toEqual([409, 'the thought is being merged into the game now']);
    expect(getThought(GAME, id)?.state).not.toBe('cancelled');
    runner.stop = could;
    const c = await cancelPOST(req(`/thoughts/${id}/cancel`, {}, gated()), ctx(id));
    expect(c.status).toBe(200);
    expect((await json(c)).data).toMatchObject({ thought: { state: 'cancelled' } });
    expect(runner.calls.at(-1)).toEqual(['stop', GAME, id]);
    expect((await cancelPOST(req(`/thoughts/${id}/cancel`, {}, gated()), ctx(id))).status).toBe(409);
    expect((await cancelPOST(req('/thoughts/t-00000000/cancel', {}, gated()), ctx('t-00000000'))).status).toBe(404);
  });
});
