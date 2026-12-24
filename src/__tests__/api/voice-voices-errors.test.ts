/** The voices list and the cast route: a failure keeps the envelope, and a cast outside a round reaches the log. */
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const voice = { id: 'v1', gameId: 'gtai', characterId: 'dock-guard' };
const m = vi.hoisted(() => ({ list: vi.fn(), log: vi.fn(() => '/log.md') }));
vi.mock('@/lib/voice/conn', () => ({ getVoiceDb: () => ({}), questRoot: () => '/root', VOICE_GAMES: ['gtai'] }));
vi.mock('@/lib/voice/gate', () => ({ gateRefusal: () => null }));
vi.mock('@/lib/voice/voice-db', async (load) => ({ ...(await load<object>()), listVoices: m.list, getVoice: () => voice }));
vi.mock('@/lib/voice/castingView', () => ({ writeCastingLog: m.log }));
vi.mock('@/lib/voice/ownerActions', () => ({ castByOwner: () => voice }));
import { GET } from '@/app/api/games/[gameId]/voice/voices/route';
import { POST as cast } from '@/app/api/games/[gameId]/voice/voices/cast/route';

const ctx = { params: Promise.resolve({ gameId: 'gtai' }) };
afterEach(() => { vi.clearAllMocks(); });

describe('voices', () => {
  it('a list that can not be read answers the error envelope', async () => {
    m.list.mockImplementation(() => { throw new Error('database is locked'); });
    const r = await GET(new NextRequest('http://localhost/api/games/gtai/voice/voices'), ctx).catch((e: Error) => new Response(`threw: ${e.message}`, { status: 599 }));
    expect(r.status).toBe(500);
    expect(await r.json()).toMatchObject({ success: false, error: 'database is locked' });
  });

  it('casting a voice outside a round rewrites the character\'s casting log', async () => {
    const r = await cast(new NextRequest('http://localhost/api/games/gtai/voice/voices/cast', { method: 'POST', body: JSON.stringify({ voiceId: 'v1' }) }), ctx);
    expect(r.status).toBe(200);
    expect(m.log).toHaveBeenCalledWith({}, '/root', 'gtai', 'dock-guard');
  });
});
