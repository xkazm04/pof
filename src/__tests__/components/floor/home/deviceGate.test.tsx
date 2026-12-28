// @vitest-environment jsdom
// @vitest-environment-options { "url": "http://192.168.1.10:3001/" }
/** `/` opened from another machine: nothing of a game is asked for or shown before this device was let in. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/floor/FloorApp', () => ({ default: ({ gameId, title }: { gameId: string; title: string }) => <p data-testid="plan">{`${gameId}|${title}`}</p> }));

import { FloorHome } from '@/components/floor/home/FloorHome';
import { UI_TIMEOUTS } from '@/lib/constants';
import { DEVICE_NOT_ALLOWED } from '@/lib/devices/wire';
import { useGamesListStore } from '@/stores/gamesListStore';

let me: { here: boolean; canAct: boolean } | null;
let claim: 'waiting' | 'allowed' | 'refused' | 'gone';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  window.history.replaceState(null, '', '/?g=alpha');
  me = { here: false, canAct: false };
  claim = 'waiting';
  useGamesListStore.setState({ status: 'idle', games: [], registered: [], error: null });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const say = (data: unknown) => new Response(JSON.stringify({ success: true, data }));
    if (url === '/api/devices/me') { if (!me) throw new TypeError('Failed to fetch'); return say(me); }
    if (url === '/api/devices/request') return say({ code: '123456', expiresAt: 0 });
    if (url === '/api/devices/claim') { if (claim === 'allowed') me = { here: false, canAct: true }; return say({ state: claim }); }
    return me?.canAct
      ? say({ games: [{ id: 'alpha', title: 'The alpha', engine: { kind: 'web' }, builtIn: false, root: 'D:/a' }] })
      : new Response(JSON.stringify({ success: false, error: DEVICE_NOT_ALLOWED }), { status: 403 });
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const says = () => screen.getByRole('status').textContent;

describe('a device that was not let in', () => {
  it('waits for the answer, then is told that this Poof is private, and names no game', async () => {
    render(<FloorHome />);
    expect(screen.getByTestId('floor-boot')).toBeTruthy();
    await wait();
    expect(screen.getByRole('heading').textContent).toBe('This Poof is private');
    expect(screen.queryByTestId('plan')).toBeNull();
    expect(document.body.textContent).not.toContain('alpha');
  });

  it('asks, shows its code, and opens the game of the address once it is allowed', async () => {
    render(<FloorHome />);
    await wait();
    fireEvent.click(screen.getByRole('button', { name: 'Ask to use this device' }));
    await wait();
    expect(says()).toContain('123456');
    expect(screen.queryByRole('button')).toBeNull();
    await wait(UI_TIMEOUTS.devicePoll);
    claim = 'allowed';
    await wait(UI_TIMEOUTS.devicePoll);
    await wait();
    expect(screen.getByTestId('plan').textContent).toBe('alpha|The alpha');
  });

  it.each([['refused', 'The computer refused this device.'], ['gone', 'Nobody answered in time.']] as const)('hears that it was %s and can ask again', async (state, words) => {
    render(<FloorHome />);
    await wait();
    fireEvent.click(screen.getByRole('button', { name: 'Ask to use this device' }));
    await wait();
    claim = state;
    await wait(UI_TIMEOUTS.devicePoll);
    expect(says()).toBe(words);
    expect(screen.getByRole('button', { name: 'Ask again' })).toBeTruthy();
  });
});

it('a device that was removed loses the open page when its window comes back', async () => {
  me = { here: false, canAct: true };
  render(<FloorHome />);
  await wait();
  expect(screen.getByTestId('plan')).toBeTruthy();
  me = { here: false, canAct: false };
  window.dispatchEvent(new Event('focus'));
  await wait();
  expect(screen.queryByTestId('plan')).toBeNull();
  expect(screen.getByTestId('device-gate')).toBeTruthy();
});

it('the computer Poof runs on opens its games at its own network address too', async () => {
  me = { here: true, canAct: false };
  render(<FloorHome />);
  await wait();
  expect(screen.getByTestId('plan')).toBeTruthy();
});

it('a server that does not answer is the plan\u2019s to report: the page does not wait for ever', async () => {
  me = null;
  render(<FloorHome />);
  await wait();
  expect(screen.getByTestId('plan')).toBeTruthy();
});
