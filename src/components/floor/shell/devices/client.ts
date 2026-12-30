'use client';

/**
 * The page's side of devices (`docs/architecture/devices.md`): what this page may do, a device's asking, and the
 * owner's list. The owner's calls carry the page token; the server refuses them anywhere but at the computer Poof runs on.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { DeviceAsked, DeviceClaim, DeviceList, DeviceMe } from '@/lib/devices/wire';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { VOICE_GATE_TTL_MS } from '@/lib/voice/gateHeader';
import { err, type Result } from '@/types/result';

/**
 * What this page may do, read again when the window comes back (a device may have been removed). `me` is null until
 * known; `asked` turns true with the first reply, also when that was a failure. `on: false` asks nothing.
 */
export function useDeviceMe(on = true): { me: DeviceMe | null; asked: boolean; reread: () => void } {
  const [me, setMe] = useState<DeviceMe | null>(null);
  const [asked, setAsked] = useState(false);
  const reread = useCallback(() => {
    void tryApiFetch<DeviceMe>('/api/devices/me').then((r) => {
      if (r.ok && typeof r.data?.canAct === 'boolean') setMe(r.data);
      setAsked(true);
    });
  }, []);
  useEffect(() => {
    if (!on) return;
    reread();
    window.addEventListener('focus', reread);
    return () => window.removeEventListener('focus', reread);
  }, [on, reread]);
  return { me, asked, reread };
}

const never = () => () => {};
const LOCAL_NAME = /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/;
/** The page was opened at a name that only the computer Poof runs on has. The first paint takes it so: there it asks nothing. */
export const useLocalName = (): boolean => useSyncExternalStore(never, () => LOCAL_NAME.test(window.location.hostname), () => true);

/** The device's own words for itself, from its browser. The owner reads them as unverified. */
export function deviceName(ua: string): string {
  const kind = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /Windows/.test(ua) ? 'Windows computer' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux computer' : 'A device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return browser ? `${kind}, ${browser}` : kind;
}

/** `crypto.randomUUID` needs https; `getRandomValues` works on a phone over plain http too. */
const newNonce = (): string => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export type Asking =
  | { step: 'idle' | 'sending' | 'allowed' | 'refused' | 'gone' }
  | { step: 'waiting'; code: string }
  | { step: 'failed'; error: string };

/** This device's question and the answer to it, looked for while it is open. */
export function useAsk(onAllowed: () => void): { asking: Asking; ask: () => void } {
  const [asking, setAsking] = useState<Asking>({ step: 'idle' });
  const [nonce, setNonce] = useState<string | null>(null);
  const ask = useCallback(() => {
    const mine = newNonce();
    setNonce(null);
    setAsking({ step: 'sending' });
    void tryApiFetch<DeviceAsked>('/api/devices/request', post({ nonce: mine, name: deviceName(navigator.userAgent) })).then((r) => {
      if (!r.ok) { setAsking({ step: 'failed', error: r.error }); return; }
      setNonce(mine);
      setAsking({ step: 'waiting', code: r.data.code });
    });
  }, []);
  useEffect(() => {
    if (!nonce) return;
    let done = false;
    const id = setInterval(() => {
      void tryApiFetch<DeviceClaim>('/api/devices/claim', post({ nonce })).then((r) => {
        // A lost reply is asked again; only an answer ends the wait.
        if (done || !r.ok || r.data.state === 'waiting') return;
        done = true;
        clearInterval(id);
        setAsking({ step: r.data.state });
        if (r.data.state === 'allowed') onAllowed();
      });
    }, UI_TIMEOUTS.devicePoll);
    return () => { done = true; clearInterval(id); };
  }, [nonce, onAllowed]);
  return { asking, ask };
}

let held: { token: string; at: number } | null = null;

/** The owner's page token, kept for half its life: the list is read every few seconds. */
async function pageToken(gameId: string): Promise<Result<string, string>> {
  if (held && Date.now() - held.at < VOICE_GATE_TTL_MS / 2) return { ok: true, data: held.token };
  const r = await tryApiFetch<{ token?: unknown }>(`/api/games/${encodeURIComponent(gameId)}/status/gate`);
  if (!r.ok) return r;
  if (typeof r.data?.token !== 'string') return err('Poof gave this page no permission to manage devices.');
  held = { token: r.data.token, at: Date.now() };
  return { ok: true, data: r.data.token };
}

async function owner<T>(gameId: string, url: string, init: RequestInit = {}): Promise<Result<T, string>> {
  const t = await pageToken(gameId);
  if (!t.ok) return t;
  const r = await tryApiFetch<T>(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: t.data } });
  // A restarted server knows no earlier token: the next call asks for a new one.
  if (!r.ok) held = null;
  return r;
}

export const readDevices = (gameId: string) => owner<DeviceList>(gameId, '/api/devices');
export const answerDevice = (gameId: string, id: string, allow: boolean) =>
  owner<unknown>(gameId, `/api/devices/requests/${encodeURIComponent(id)}`, post({ allow }));
export const removeDevice = (gameId: string, id: string) => owner<unknown>(gameId, `/api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** The owner's list, read while the page is visible when `every` is set. */
export function useDeviceList(gameId: string, every: number | null): { list: DeviceList | null; error: string | null; reread: () => void } {
  const [state, setState] = useState<{ list: DeviceList | null; error: string | null }>({ list: null, error: null });
  const reread = useCallback(() => {
    void readDevices(gameId).then((r) => setState((s) => (r.ok && Array.isArray(r.data?.requests)
      ? { list: r.data, error: null }
      : { list: s.list, error: r.ok ? 'Poof answered something else than the list of devices.' : r.error })));
  }, [gameId]);
  useEffect(() => {
    reread();
    if (every === null) return;
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') reread(); }, every);
    return () => clearInterval(id);
  }, [reread, every]);
  return { ...state, reread };
}
