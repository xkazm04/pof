// @vitest-environment node
/** The stamp on a request says where the connection comes from, whatever the caller writes in its headers. */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PEER_HEADER, cameTooEarly, isThisComputer, peerOf, stampOf, stampPeers } from '@/lib/devices/peer';
import { proxy } from '@/proxy';

// The test setup counts an unstamped request as this computer; here the real rule is the subject.
vi.unmock('@/lib/devices/peer');

const req = (remoteAddress: string | undefined, localAddress: string, headers: Record<string, string> = {}) => peerOf({ headers, socket: { remoteAddress, localAddress } });

const games = 'http://localhost:3001/api/games?x=1';
const door = (headers: Record<string, string>, method = 'GET') => proxy(new NextRequest(games, { method, headers: { host: 'localhost:3001', ...headers } }));

describe('a server that never stamps', () => {
  it('refuses, and does not send a request round for ever', () => {
    expect(door({ [PEER_HEADER]: 'here' }).status).toBe(403);
  });
});

describe('peerOf', () => {
  it('takes this machine from its loopback or its own address', () => {
    expect(req('127.0.0.1', '127.0.0.1')).toBe('here');
    expect(req('::ffff:127.0.0.1', '::ffff:127.0.0.1')).toBe('here');
    expect(req('::1', '::1')).toBe('here');
    expect(req('::ffff:192.168.1.10', '::ffff:192.168.1.10')).toBe('here');
  });
  it('takes everything else as away: another machine, a closed socket, a request a tunnel passed on', () => {
    expect(req('192.168.1.20', '192.168.1.10')).toBe('away');
    expect(req(undefined, '192.168.1.10')).toBe('away');
    expect(req('127.0.0.1', '127.0.0.1', { 'x-forwarded-for': '203.0.113.9' })).toBe('away');
    expect(req('127.0.0.1', '127.0.0.1', { forwarded: 'for=203.0.113.9' })).toBe('away');
  });
});

describe('stampPeers', () => {
  let server: http.Server;
  let at: string;
  beforeAll(async () => {
    stampPeers();
    stampPeers();
    server = http.createServer((r, res) => res.end(String(r.headers[PEER_HEADER])));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((done) => server.close(done)));
  const said = async (headers: Record<string, string> = {}) => (await fetch(at, { headers })).text();

  it('writes over what the caller sent', async () => {
    expect(await said()).toBe(stampOf('here'));
    expect(await said({ [PEER_HEADER]: 'away' })).toBe(stampOf('here'));
    expect(await said({ [PEER_HEADER]: 'here', 'x-forwarded-for': '127.0.0.1' })).toBe(stampOf('away'));
  });
  it('counts a request without a stamp as away', () => {
    expect(isThisComputer(new Headers())).toBe(false);
    expect(isThisComputer(new Headers({ [PEER_HEADER]: stampOf('here') }))).toBe(true);
  });
  // Measured 2026-12-28: the port answers up to two seconds before the stamp is in place, and nothing overwrites these.
  it('takes no word of a request that came before the stamp was in place', () => {
    expect(isThisComputer(new Headers({ [PEER_HEADER]: 'here' }))).toBe(false);
    for (const early of [{}, { [PEER_HEADER]: 'here' }, { [PEER_HEADER]: `here ${'0'.repeat(36)}` }]) expect(cameTooEarly(new Headers(early as Record<string, string>))).toBe(true);
    for (const peer of ['here', 'away'] as const) expect(cameTooEarly(new Headers({ [PEER_HEADER]: stampOf(peer) }))).toBe(false);
  });
  it('has an early request sent once more, with its method, and answers the stamped one', () => {
    for (const method of ['GET', 'POST']) {
      const early = door({ [PEER_HEADER]: 'here' }, method);
      expect([early.status, early.headers.get('location')]).toEqual([307, games]);
    }
    expect(door({ [PEER_HEADER]: stampOf('here') }).status).toBe(200);
    expect(door({ [PEER_HEADER]: stampOf('away') }).status).toBe(403);
  });
});
