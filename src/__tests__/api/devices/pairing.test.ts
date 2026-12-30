// @vitest-environment node
/** Ask, allow at this computer, act, remove, refused again: through the real routes, by the real rule of who is here. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as register } from '@/app/api/games/route';
import { GET as statusGate } from '@/app/api/games/[gameId]/status/gate/route';
import { GET as voiceGate } from '@/app/api/games/[gameId]/voice/gate/route';
import { POST as actions } from '@/app/api/games/[gameId]/status/actions/route';
import { GET as list } from '@/app/api/devices/route';
import { GET as me } from '@/app/api/devices/me/route';
import { POST as ask } from '@/app/api/devices/request/route';
import { POST as claim } from '@/app/api/devices/claim/route';
import { POST as answer } from '@/app/api/devices/requests/[id]/route';
import { DELETE as remove } from '@/app/api/devices/[id]/route';
import { OPEN_REQUEST_CAP } from '@/lib/devices/requests';
import { UI_TIMEOUTS } from '@/lib/constants';
import { getDb } from '@/lib/db';
import { proxy } from '@/proxy';
import { PEER_HEADER, stampOf } from '@/lib/devices/peer';
import type { DeviceList } from '@/lib/devices/wire';
import { AT, PHONE, desk, get, params, send } from './fixtures';

vi.unmock('@/lib/devices/peer');

const nonce = (n: number | string) => `nonce-${n}`.padEnd(40, 'x');
const game = params({ gameId: 'gtai' });
const WRITE = { ...PHONE, origin: AT };

const data = async <T>(r: Response): Promise<T> => ((await r.json()) as { data: T }).data;
const asks = (n: number | string, name: unknown = 'iPhone') => ask(send('POST', '/api/devices/request', WRITE, { nonce: nonce(n), name }));
const claims = (n: number | string, headers: Record<string, string> = WRITE) => claim(send('POST', '/api/devices/claim', headers, { nonce: nonce(n) }));
const owned = async () => data<DeviceList>(await list(get('/api/devices', desk())));
const says = (id: string, allow: boolean, headers: Record<string, string> = desk()) =>
  answer(send('POST', `/api/devices/requests/${id}`, headers, { allow }), params({ id }));

/** A phone asks and the owner allows it: its cookie. */
async function pair(n: number | string): Promise<{ cookie: string; set: string }> {
  const { code } = await data<{ code: string }>(await asks(n));
  const id = (await owned()).requests.find((r) => r.code === code)!.id;
  expect((await says(id, true)).status).toBe(200);
  const set = (await claims(n)).headers.get('set-cookie')!;
  return { cookie: set.split(';')[0], set };
}

beforeEach(async () => {
  vi.useRealTimers();
  (globalThis as { __poofDeviceRequests?: unknown[] }).__poofDeviceRequests = [];
  await owned();
  getDb().exec('DELETE FROM approved_devices');
});

describe('asking', () => {
  it('shows the owner the code the device shows, and its name as one short line of its own words', async () => {
    const asked = await data<{ code: string }>(await asks(1, `Anna's\n\u202Ephone ${'x'.repeat(100)}`));
    expect(asked.code).toMatch(/^\d{6}$/);
    const [r] = (await owned()).requests;
    expect(r.code).toBe(asked.code);
    expect(r.name).toHaveLength(60);
    expect(r.name).not.toMatch(/[\n\u202E]/);
    expect(JSON.stringify(r)).not.toContain(nonce(1));
  });

  it('is one question however often it is sent, and a flood is stopped at the cap', async () => {
    const codes = [await data<{ code: string }>(await asks(1)), await data<{ code: string }>(await asks(1))];
    expect(codes[0].code).toBe(codes[1].code);
    for (let i = 2; i <= OPEN_REQUEST_CAP; i++) expect((await asks(i)).status).toBe(200);
    expect((await asks('one-too-many')).status).toBe(429);
    expect((await owned()).requests).toHaveLength(OPEN_REQUEST_CAP);
  });

  it('refuses a short nonce and another website', async () => {
    expect((await ask(send('POST', '/api/devices/request', WRITE, { nonce: 'short' }))).status).toBe(400);
    const foreign = { ...PHONE, origin: 'https://evil.example' };
    expect((await ask(send('POST', '/api/devices/request', foreign, { nonce: nonce(1) }))).status).toBe(403);
    expect((await claims(1, foreign)).status).toBe(403);
  });

  it('lapses after minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await asks(1);
    vi.setSystemTime(Date.now() + UI_TIMEOUTS.deviceRequestLife + 1);
    expect((await owned()).requests).toEqual([]);
    expect(await data(await claims(1))).toEqual({ state: 'gone' });
  });
});

describe('the answer', () => {
  it('a refusal reaches the device and mints nothing; it is given once', async () => {
    await asks(1);
    const [{ id }] = (await owned()).requests;
    expect((await says(id, false)).status).toBe(200);
    expect((await says(id, true)).status).toBe(409);
    const r = await claims(1);
    expect(await data(r)).toEqual({ state: 'refused' });
    expect(r.headers.get('set-cookie')).toBeNull();
    expect((await owned()).devices).toEqual([]);
  });

  it('gives the credential once, kept as a hash, in a cookie scripts cannot read', async () => {
    const { cookie, set } = await pair(1);
    expect(set).toMatch(/; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Strict$/);
    expect(set).not.toContain('Domain');
    const secret = cookie.split('=')[1];
    expect(JSON.stringify(getDb().prepare('SELECT * FROM approved_devices').all())).not.toContain(secret);
    expect(JSON.stringify(await owned())).not.toContain(secret);
    // A used nonce and one never asked answer alike.
    expect(await data(await claims(1))).toEqual(await data(await claims('never-asked')));
  });

  it('marks the cookie Secure when the page is https', async () => {
    await asks(1);
    await says((await owned()).requests[0].id, true);
    const https = { ...PHONE, origin: `https://${PHONE.host}` };
    expect((await claims(1, https)).headers.get('set-cookie')).toMatch(/; Secure$/);
  });

  it('cannot be given from another machine, not even by an approved device with a copied page token', async () => {
    const { cookie } = await pair(1);
    await asks(2);
    const [{ id }] = (await owned()).requests;
    const approved = { ...WRITE, cookie, 'x-poof-gate': desk()['x-poof-gate'], 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
    for (const r of [
      await says(id, true, approved),
      await list(get('/api/devices', approved)),
      await remove(send('DELETE', '/api/devices/x', approved), params({ id: (await owned()).devices[0].id })),
    ]) expect(r.status).toBe(403);
    expect((await owned()).devices).toHaveLength(1);
  });
});

describe('an approved device', () => {
  it('gets a page token, answers and uses the operator routes; a removed one is refused at once', async () => {
    expect(await data(await me(get('/api/devices/me', PHONE)))).toEqual({ here: false, canAct: false });
    const { cookie } = await pair(1);
    const page = { ...PHONE, cookie };
    expect(await data(await me(get('/api/devices/me', page)))).toEqual({ here: false, canAct: true });
    const token = (await data<{ token: string }>(await statusGate(get('/api/games/gtai/status/gate', page), game))).token;
    expect((await voiceGate(get('/api/games/gtai/voice/gate', page), game)).status).toBe(200);
    const act = () => actions(send('POST', '/api/games/gtai/status/actions', { ...page, origin: AT, 'x-poof-gate': token }), game);
    const operate = () => register(send('POST', '/api/games', { ...page, origin: AT }));
    // Past the guards: what is left to refuse is the empty body.
    expect([(await act()).status, (await operate()).status]).toEqual([400, 400]);

    const [device] = (await owned()).devices;
    expect((await remove(send('DELETE', `/api/devices/${device.id}`, desk()), params({ id: device.id }))).status).toBe(200);
    expect([(await act()).status, (await operate()).status]).toEqual([403, 403]);
    expect((await statusGate(get('/api/games/gtai/status/gate', page), game)).status).toBe(403);
    expect((await owned()).devices).toEqual([]);
  });

  it('reads from Allow until Remove, and nothing before or after', async () => {
    const reads = (headers: Record<string, string>) => proxy(get('/api/games/gtai/floor', headers)).status;
    expect(reads(PHONE)).toBe(403);
    const { cookie } = await pair(1);
    expect(reads({ ...PHONE, cookie })).toBe(200);
    expect(reads({ ...PHONE, cookie: `${cookie}x` })).toBe(403);
    const [device] = (await owned()).devices;
    await remove(send('DELETE', `/api/devices/${device.id}`, desk()), params({ id: device.id }));
    expect(reads({ ...PHONE, cookie })).toBe(403);
  });

  it('is not used by another website, on a write or over https', async () => {
    const { cookie } = await pair(1);
    const foreign: Record<string, string>[] = [{ origin: 'http://192.168.1.10:8080' }, { origin: 'null' }, { 'sec-fetch-site': 'same-site' }];
    for (const extra of foreign) {
      expect((await register(send('POST', '/api/games', { ...PHONE, cookie, ...extra }))).status).toBe(403);
    }
    expect((await register(send('POST', '/api/games', { ...PHONE, host: 'evil.example', cookie }))).status).toBe(403);
  });

  it('lapses when it is not used, and stays while it is', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { cookie } = await pair(1);
    const mine = () => me(get('/api/devices/me', { ...PHONE, cookie }));
    vi.setSystemTime(Date.now() + UI_TIMEOUTS.deviceIdleExpiry - 60_000);
    expect((await data<{ canAct: boolean }>(await mine())).canAct).toBe(true);
    vi.setSystemTime(Date.now() + UI_TIMEOUTS.deviceIdleExpiry - 60_000);
    expect((await data<{ canAct: boolean }>(await mine())).canAct).toBe(true);
    vi.setSystemTime(Date.now() + UI_TIMEOUTS.deviceIdleExpiry + 1);
    expect((await data<{ canAct: boolean }>(await mine())).canAct).toBe(false);
  });
});

describe('with an operator token set', () => {
  it('takes the token from anywhere, the owner\u2019s own page on this computer, and nothing else here', async () => {
    vi.stubEnv('POF_OPERATOR_TOKEN', 's3cret');
    try {
      const run = async (headers: Record<string, string>) => (await register(send('POST', '/api/games', headers))).status;
      expect(await run({ ...PHONE, 'x-operator-token': 's3cret' })).toBe(400);
      expect(await run({ ...PHONE, 'x-operator-token': 'wrong' })).toBe(401);
      expect(await run(desk())).toBe(400);
      expect(await run({ host: 'localhost:3000', [PEER_HEADER]: stampOf('here') })).toBe(401);
      // A copied page token is not an operator token on another machine.
      expect(await run({ ...PHONE, 'x-poof-gate': desk()['x-poof-gate'] })).toBe(403);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
