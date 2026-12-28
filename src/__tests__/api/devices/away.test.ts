// @vitest-environment node
/**
 * A program on another machine can write any header. Forged browser headers give it nothing: no page token, no owner
 * write, no operator write, no council. Bodies are invalid on purpose, so nothing could start even if a guard passed.
 */
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as register } from '@/app/api/games/route';
import { GET as statusGate } from '@/app/api/games/[gameId]/status/gate/route';
import { GET as voiceGate } from '@/app/api/games/[gameId]/voice/gate/route';
import { GET as decisionsGate } from '@/app/api/games/[gameId]/decisions/gate/route';
import { POST as actions } from '@/app/api/games/[gameId]/status/actions/route';
import { POST as council } from '@/app/api/council/runs/route';
import { mintGateToken } from '@/lib/voice/gate';

vi.unmock('@/lib/devices/peer');

const ctx = { params: Promise.resolve({ gameId: 'gtai' }) };
const FORGED = {
  host: '192.168.1.10:3000', origin: 'http://192.168.1.10:3000', 'x-poof-peer': 'away',
  'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty',
};
const get = (path: string, headers: Record<string, string> = FORGED) => new NextRequest(`http://192.168.1.10:3000${path}`, { headers });
const post = (path: string, extra: Record<string, string> = {}) =>
  new NextRequest(`http://192.168.1.10:3000${path}`, { method: 'POST', headers: { ...FORGED, ...extra }, body: '{}' });

describe('forged browser headers from another machine', () => {
  it.each([['status', statusGate], ['voice', voiceGate], ['decisions', decisionsGate]] as const)('mint no %s page token', async (name, gate) => {
    const r = await gate(get(`/api/games/gtai/${name}/gate`), ctx);
    expect(r.status).toBe(403);
    expect((await r.json()).error).toContain('this device is not allowed yet');
  });

  it('write no owner answer, even with a page token that was copied', async () => {
    const r = await actions(post('/api/games/gtai/status/actions', { 'x-poof-gate': mintGateToken().token }), ctx);
    expect(r.status).toBe(403);
    expect((await r.json()).error).toContain('this device is not allowed yet');
  });

  it('write nothing through an operator route, and start no council', async () => {
    for (const r of [await register(post('/api/games')), await council(post('/api/council/runs'))]) {
      expect(r.status).toBe(403);
      expect((await r.json()).error).toContain('POF_OPERATOR_TOKEN');
    }
  });
});
