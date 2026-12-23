/** The human gate's token: a page in the browser gets one, an agent's fetch does not. The art and voice verdicts ask for it. */
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/games/[gameId]/decisions/gate/route';
import { verifyGateToken } from '@/lib/voice/gate';

const get = (headers: Record<string, string> = {}, gameId = 'gtai') =>
  GET(new NextRequest(`http://localhost/api/games/${gameId}/decisions/gate`, { headers }), { params: Promise.resolve({ gameId }) });

describe('the token of the human gate', () => {
  it('is refused to a command line and given to a page of the browser, and then it works', async () => {
    expect((await get()).status).toBe(403);
    const r = await get({ 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' });
    expect(r.status).toBe(200);
    const { data } = await r.json() as { data: { token: string } };
    expect(verifyGateToken(data.token)).toBe(true);
  });
});
