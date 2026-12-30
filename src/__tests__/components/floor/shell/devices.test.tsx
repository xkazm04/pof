/** The band on another device and on the owner's page, and the devices in "This Poof". */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceBand } from '@/components/floor/shell/devices/DeviceBand';
import { DevicesSection } from '@/components/floor/shell/devices/DevicesSection';
import { deviceName } from '@/components/floor/shell/devices/client';
import { UI_TIMEOUTS } from '@/lib/constants';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { useGamesListStore } from '@/stores/gamesListStore';

type Sent = { url: string; method: string; headers: Record<string, string>; body: unknown };
let sent: Sent[];
let answers: Record<string, unknown>;

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  answers = {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    sent.push({ url, method: init?.method ?? 'GET', headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const data = url.endsWith('/status/gate') ? { token: 'page-token' } : (answers[url] ?? {});
    return { ok: true, status: 200, json: async () => ({ success: true, data }) };
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await wait(); };
const posted = (url: string) => sent.filter((s) => s.url === url && s.method === 'POST');

describe('where the page can not prove that it is the owner\u2019s', () => {
  it('says it can look and not answer, asks with a nonce of its own, shows the code and then that it was allowed', async () => {
    answers = { '/api/devices/me': { here: false, canAct: false }, '/api/devices/request': { code: '123456', expiresAt: 0 }, '/api/devices/claim': { state: 'waiting' } };
    render(<DeviceBand gameId="gtai" />);
    await wait();
    expect(screen.getByRole('status').textContent).toContain('This device can look, not answer.');
    await press('Ask to use this device');
    const [asked] = posted('/api/devices/request');
    expect((asked.body as { nonce: string }).nonce).toMatch(/^[0-9a-f]{48}$/);
    expect(screen.getByText('123456')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();

    await wait(UI_TIMEOUTS.devicePoll);
    expect(posted('/api/devices/claim')[0].body).toEqual({ nonce: (asked.body as { nonce: string }).nonce });
    answers['/api/devices/claim'] = { state: 'allowed' };
    answers['/api/devices/me'] = { here: false, canAct: true };
    await wait(UI_TIMEOUTS.devicePoll);
    await wait();
    expect(screen.getByRole('status').textContent).toContain('You can answer from this device now.');
    // It never reads the owner's list.
    expect(sent.some((s) => s.url === '/api/devices')).toBe(false);
  });

  it('says a refusal in words and can ask again', async () => {
    answers = { '/api/devices/me': { here: false, canAct: false }, '/api/devices/request': { code: '000001', expiresAt: 0 }, '/api/devices/claim': { state: 'refused' } };
    render(<DeviceBand gameId="gtai" />);
    await wait();
    await press('Ask to use this device');
    await wait(UI_TIMEOUTS.devicePoll);
    expect(screen.getByRole('status').textContent).toContain('The computer refused it.');
    expect(screen.getByRole('button', { name: 'Ask to use this device' })).toBeTruthy();
  });
});

describe('on the computer Poof runs on', () => {
  const asking = { requests: [{ id: 'r1', code: '424242', name: 'iPhone, Safari', expiresAt: 0 }], devices: [] };

  it('shows who asks, takes no focus, and Allow ignores a press for a moment', async () => {
    answers = { '/api/devices/me': { here: true, canAct: true }, '/api/devices': asking };
    render(<DeviceBand gameId="gtai" />);
    await wait();
    await wait();
    const band = screen.getByTestId('device-asks');
    expect(band.textContent).toContain('424242');
    expect(band.textContent).toContain('open this Poof and answer for you');
    expect(band.textContent).toContain('iPhone, Safari');
    expect(band.textContent).toContain('not verified');
    expect(document.activeElement).toBe(document.body);
    await press('Allow');
    expect(posted('/api/devices/requests/r1')).toEqual([]);
    await wait(UI_TIMEOUTS.arrivalGuard);
    await press('Allow');
    const [allowed] = posted('/api/devices/requests/r1');
    expect(allowed.body).toEqual({ allow: true });
    expect(allowed.headers[STATUS_GATE_HEADER]).toBe('page-token');
  });

  it('refuses at once', async () => {
    answers = { '/api/devices/me': { here: true, canAct: true }, '/api/devices': asking };
    render(<DeviceBand gameId="gtai" />);
    await wait();
    await wait();
    await press('Refuse');
    expect(posted('/api/devices/requests/r1')[0].body).toEqual({ allow: false });
  });

  it('lists the devices and removes one', async () => {
    answers = { '/api/devices/me': { here: true, canAct: true }, '/api/devices': { requests: [], devices: [{ id: 'd1', name: 'iPad, Safari', approvedAt: 0, lastUsedAt: 0 }] } };
    render(<DevicesSection gameId="gtai" />);
    await wait();
    await wait();
    await press('Remove iPad, Safari');
    expect(sent.some((s) => s.url === '/api/devices/d1' && s.method === 'DELETE')).toBe(true);
  });
});

it('a device elsewhere is told where devices are managed', async () => {
  answers = { '/api/devices/me': { here: false, canAct: true } };
  render(<DevicesSection gameId="gtai" />);
  await wait();
  expect(screen.getByTestId('devices-section').textContent).toContain('on the computer Poof runs on');
  expect(sent.some((s) => s.url === '/api/devices')).toBe(false);
});

it('a device names itself from its browser', () => {
  expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1')).toBe('iPhone, Safari');
  expect(deviceName('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe('Android phone, Chrome');
});

it('the owner\u2019s page adds a game with its page token when an operator token is set', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    sent.push({ url, method: init?.method ?? 'GET', headers, body: undefined });
    if (url.endsWith('/status/gate')) return { ok: true, json: async () => ({ success: true, data: { token: 'page-token' } }) };
    return { ok: false, status: 401, json: async () => ({ success: false, error: 'Unauthorized: a valid operator token is required for this endpoint' }) };
  }));
  const r = await useGamesListStore.getState().register('C:/games/one');
  expect(r.ok).toBe(false);
  expect(posted('/api/games').map((s) => s.headers[STATUS_GATE_HEADER])).toEqual([undefined, 'page-token']);
});
