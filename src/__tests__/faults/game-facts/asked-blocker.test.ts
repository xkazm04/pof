import { expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/games/[gameId]/status/route';
import { POST } from '@/app/api/games/[gameId]/status/write/route';

it('restores a blocked decision when the agent switches to another question', async () => {
  const base = 'http://localhost/api/games/gtai/status';
  const context = { params: Promise.resolve({ gameId: 'gtai' }) };
  const dimension = 'vision.goal';
  const write = async (input: object) => {
    const response = await POST(new NextRequest(base + '/write', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'writeDecision', ...input }),
    }), context);
    expect(response.status).toBe(200);
  };
  const readState = async () => {
    const response = await GET(new NextRequest(base), context);
    expect(response.status).toBe(200);
    return (await response.json()).data.dimensions[dimension].state;
  };

  await write({ dimension, action: 'block', reason: 'Waiting for the playtest results' });
  expect(await readState()).toBe('blocked');
  await write({ dimension, action: 'ask' });
  expect(await readState()).toBe('asked');
  await write({ dimension: 'vision.scope', action: 'ask' });

  expect(await readState()).toBe('blocked');
});
