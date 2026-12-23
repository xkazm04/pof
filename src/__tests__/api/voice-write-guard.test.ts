/**
 * The voice writes that are not behind the page's human gate (they add takes, candidates or files, and three of them
 * spend voice credits) refuse a request sent by another website, like every other write of a game. An unknown game id
 * keeps the test free of effects: the guard answers before the game is looked at.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as takes } from '@/app/api/games/[gameId]/voice/takes/route';
import { POST as casting } from '@/app/api/games/[gameId]/voice/casting/route';
import { POST as voices } from '@/app/api/games/[gameId]/voice/voices/route';
import { POST as exportQuest } from '@/app/api/games/[gameId]/voice/export/route';
import { POST as readback } from '@/app/api/games/[gameId]/voice/readback/route';

const ROUTES = { takes, casting, voices, export: exportQuest, readback };
const ctx = { params: Promise.resolve({ gameId: 'no-such-game' }) };
const post = (name: string, headers: Record<string, string>) =>
  new NextRequest(`http://localhost:3001/api/games/no-such-game/voice/${name}`, { method: 'POST', body: '{}', headers: { host: 'localhost:3001', ...headers } });

const before = process.env.POF_OPERATOR_TOKEN;
beforeEach(() => { delete process.env.POF_OPERATOR_TOKEN; });
afterEach(() => { if (before === undefined) delete process.env.POF_OPERATOR_TOKEN; else process.env.POF_OPERATOR_TOKEN = before; });

describe('voice writes refuse another website', () => {
  it.each(Object.entries(ROUTES))('%s: a cross-site page is refused, the app and a script pass', async (name, POST) => {
    expect((await POST(post(name, { origin: 'https://elsewhere.example' }), ctx)).status).toBe(403);
    expect((await POST(post(name, { origin: 'http://localhost:3001' }), ctx)).status).toBe(404);
    expect((await POST(post(name, {}), ctx)).status).toBe(404);
  });

  it.each(Object.entries(ROUTES))('%s: with an operator token set, a call without it is refused', async (name, POST) => {
    process.env.POF_OPERATOR_TOKEN = 'secret';
    expect((await POST(post(name, {}), ctx)).status).toBe(401);
    expect((await POST(post(name, { 'x-operator-token': 'secret' }), ctx)).status).toBe(404);
  });
});
