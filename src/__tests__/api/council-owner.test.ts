/**
 * The council routes: a preset council is started from the page only (an agent gets 403), a blind preset run draws its
 * seat order, Stop takes the page's token as well as an operator, and the facts are not handed to a stranger. The
 * runner is mocked or given fake seats and a fake CLI probe: nothing is ever started.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const started = vi.hoisted(() => ({ inputs: [] as { seats: { model: string }[] }[] }));
vi.mock('@/lib/council/runner', async (real) => ({
  ...(await real<typeof import('@/lib/council/runner')>()),
  tryStartRun: (input: never) => { started.inputs.push(input); return { ok: true, data: input }; },
  cancelRun: async () => ({ ok: true, data: {} }),
  startRun: () => { throw new Error('a test never starts a council'); },
}));

import { POST as runsPOST } from '@/app/api/council/runs/route';
import { DELETE as runDELETE } from '@/app/api/council/runs/[runId]/route';
import { GET as presetsGET } from '@/app/api/council/presets/route';
import { POST as submitPOST } from '@/app/api/games/[gameId]/studio/submit/route';
import { configureCliProbe } from '@/lib/council/cliStatus';
import { listPresets } from '@/lib/council/presets';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { mintGateToken } from '@/lib/voice/gate';

const page = () => ({ 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [STATUS_GATE_HEADER]: mintGateToken().token });
const req = (url: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${url}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const prev = process.env.POF_OPERATOR_TOKEN;
beforeAll(() => { delete process.env.POF_OPERATOR_TOKEN; configureCliProbe(async () => ({ state: 'ready' })); });
afterAll(() => { configureCliProbe(); if (prev !== undefined) process.env.POF_OPERATOR_TOKEN = prev; else delete process.env.POF_OPERATOR_TOKEN; });

describe('the owner\'s council', () => {
  it('an agent can not start one for the owner: the Studio submit answers 403', async () => {
    const r = await submitPOST(req('/api/games/gtai/studio/submit', 'POST', { explorationId: 'ex-1', verdicts: [], more: { direction: 'd', preset: 'opus-vs-sol' } }),
      { params: Promise.resolve({ gameId: 'gtai' }) });
    expect(r.status).toBe(403);
    expect(started.inputs).toEqual([]);
  });

  it('an agent\'s run waits for the owner\'s yes: without "confirmed" nothing is started', async () => {
    started.inputs.length = 0;
    for (const extra of [{}, { confirmed: false }, { confirmed: 'true' }]) {
      const r = await runsPOST(req('/api/council/runs', 'POST', { preset: 'opus-vs-sol', ...extra }));
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: string }).error).toContain('Nothing was started');
    }
    expect(started.inputs).toEqual([]);
    expect((await runsPOST(req('/api/council/runs', 'POST', { preset: 'opus-vs-sol', confirmed: true }))).status).toBe(201);
    expect(started.inputs).toHaveLength(1);
    expect(started.inputs[0]).not.toHaveProperty('confirmed');
  });

  it('a blind preset run draws the seat order; an open one keeps the preset\'s', async () => {
    const [preset] = listPresets();
    const firsts = async (blind: boolean) => {
      started.inputs.length = 0;
      for (let i = 0; i < 60; i++) await runsPOST(req('/api/council/runs', 'POST', { preset: preset.id, blind, confirmed: true }));
      return new Set(started.inputs.map((x) => x.seats[0].model));
    };
    expect((await firsts(true)).size).toBe(preset.seats.length);
    expect([...(await firsts(false))]).toEqual([preset.seats[0].model]);
  });

  it('one preset can make pictures: its seats are codex only, and the Hall is told so', async () => {
    const r = await presetsGET(req('/api/council/presets?facts=1', 'GET', undefined, page()));
    const { data } = (await r.json()) as { data: { presets: { id: string; seats: { cli: string }[]; kinds: { image: { ok: boolean } } }[] } };
    const pictures = data.presets.filter((p) => p.kinds.image.ok);
    expect(pictures.map((p) => p.id)).toEqual(['astra-vs-sol']);
    expect(pictures[0].seats.map((s) => s.cli)).toEqual(['codex', 'codex']);
  });

  it('stop takes the page token where an operator token is set, and refuses without either', async () => {
    process.env.POF_OPERATOR_TOKEN = 'secret';
    const ctx = { params: Promise.resolve({ runId: 'cr-1' }) };
    expect((await runDELETE(req('/api/council/runs/cr-1', 'DELETE'), ctx)).status).toBe(401);
    expect((await runDELETE(req('/api/council/runs/cr-1', 'DELETE', undefined, page()), ctx)).status).toBe(200);
    expect((await presetsGET(req('/api/council/presets?facts=1', 'GET'))).status).toBe(401);
    expect((await presetsGET(req('/api/council/presets?facts=1', 'GET', undefined, page()))).status).toBe(200);
    expect((await presetsGET(req('/api/council/presets', 'GET'))).status).toBe(200);
    delete process.env.POF_OPERATOR_TOKEN;
  });
});
