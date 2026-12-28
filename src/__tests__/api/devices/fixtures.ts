/** Requests as a phone on the network and as the page on this computer send them. */
import { NextRequest } from 'next/server';
import { PEER_HEADER, stampOf } from '@/lib/devices/peer';
import { mintGateToken } from '@/lib/voice/gate';

export const HOST = '192.168.1.10:3000';
export const AT = `http://${HOST}`;

/** A phone's browser on plain http: no `Sec-Fetch-*`, and `Origin` only on a write. */
export const PHONE = { host: HOST, [PEER_HEADER]: stampOf('away') };
/** The owner's page on this computer. */
export const DESK = { host: 'localhost:3000', [PEER_HEADER]: stampOf('here'), 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };

export const desk = () => ({ ...DESK, 'x-poof-gate': mintGateToken().token });

export const get = (path: string, headers: Record<string, string>) => new NextRequest(`${AT}${path}`, { headers });

export function send(method: string, path: string, headers: Record<string, string>, body: unknown = {}) {
  return new NextRequest(`${AT}${path}`, { method, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

export const params = <T extends Record<string, unknown>>(p: T) => ({ params: Promise.resolve(p) });
