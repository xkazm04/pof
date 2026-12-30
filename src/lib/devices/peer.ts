/**
 * Whether a request comes from this computer, from the connection itself and never from what the caller wrote.
 *
 * Every header can be written by any program that can reach the port, `X-Forwarded-For` included (Next keeps the one it
 * is given). Node announces each request with its socket before a handler sees it (`http.server.request.start`), so
 * `stampPeers()`, called once at server start (`src/instrumentation.ts`), writes `x-poof-peer` over whatever was sent.
 *
 * - `here`: the other end is this machine: a loopback address, or the very address it was called at. Nothing on the
 *   network can hold a connection from such an address.
 * - `away`: anything else, and a request a proxy or tunnel on this machine passed on (it carries forwarding headers).
 * - No stamp (the server did not start through the instrumentation): treated as `away`.
 *
 * The port answers a second or two before the stamp is in place, and Next holds such a request until it is ready. It
 * carries whatever its sender wrote, so a stamp holds a mark that only this server process knows; one without it is no
 * stamp (`cameTooEarly`).
 */
import { randomUUID } from 'node:crypto';
import diagnostics from 'node:diagnostics_channel';
import type { IncomingMessage } from 'node:http';

export const PEER_HEADER = 'x-poof-peer';
const CHANNEL = 'http.server.request.start';
const FORWARDED = ['forwarded', 'x-forwarded-for', 'x-real-ip', 'via'];

type Headers = { get(name: string): string | null };
type Peer = 'here' | 'away';

// One mark and one subscription per process: each route bundle may evaluate this module again.
const held = globalThis as typeof globalThis & { __poofPeers?: boolean; __poofPeerMark?: string };
const MARK = (held.__poofPeerMark ??= randomUUID());

/** The header as this process writes it. */
export const stampOf = (peer: Peer): string => `${peer} ${MARK}`;

const plain = (address: string | undefined): string => (address ?? '').replace(/^::ffff:/i, '');
const isLoopback = (address: string): boolean => address === '::1' || /^127\./.test(address);

/** Where a request comes from, by its socket and the headers it arrived with. */
export function peerOf(req: Pick<IncomingMessage, 'headers'> & { socket: { remoteAddress?: string; localAddress?: string } }): Peer {
  const from = plain(req.socket.remoteAddress);
  if (!from || FORWARDED.some((name) => req.headers[name] !== undefined)) return 'away';
  return isLoopback(from) || from === plain(req.socket.localAddress) ? 'here' : 'away';
}

const stamp = (message: unknown): void => {
  const req = (message as { request?: IncomingMessage }).request;
  if (req) req.headers[PEER_HEADER] = stampOf(peerOf(req));
};

/** Stamp every request of this process. Once: a dev server registers again after a reload. */
export function stampPeers(): void {
  if (held.__poofPeers) return;
  held.__poofPeers = true;
  diagnostics.subscribe(CHANNEL, stamp);
}

/** True only for a request the server itself stamped as coming from this computer. */
export function isThisComputer(h: Headers): boolean {
  return h.get(PEER_HEADER) === stampOf('here');
}

/** The request came before this server could tell where from. Sent once more it is stamped. */
export function cameTooEarly(h: Headers): boolean {
  const said = h.get(PEER_HEADER);
  return held.__poofPeers === true && said !== stampOf('here') && said !== stampOf('away');
}
