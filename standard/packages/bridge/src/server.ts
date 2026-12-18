/**
 * The `pof.bridge/1` HTTP surface over node:http.
 *
 * - `GET  /pof-bridge/status`: any origin, no token; reports providers and whether the sent token is paired.
 * - `POST /pof-bridge/pair`: the 6-digit code from the terminal buys a device token (globally rate-capped).
 * - `POST /pof-bridge/ai`: bearer token, then body, game allowlist, rate cap, prompt size, provider,
 *   a concurrency slot, and the call under a timeout. Every refusal is a `pof.ai/1` reason.
 *
 * Admission runs before any of it: a peer that is not loopback or a private-network address is
 * refused with no body. Failed pairings and bad tokens wait a fixed delay, so guessing is slow and
 * timing says nothing.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  BRIDGE_PROTOCOL,
  BridgeAiResponseSchema,
  BridgePairRequestSchema,
  parseBridgeAiRequest,
  runParse,
  type BridgeAiResponse,
  type BridgePairResponse,
  type BridgeStatus,
  type ParseIssue,
} from '@pof-std/contracts';
import type { DeviceRecord, DeviceStore } from './devices.ts';
import { Semaphore, SlidingWindowLimiter } from './limits.ts';
import type { PairingCodes } from './pairing.ts';
import { promptChars } from './prompt.ts';
import type { BridgeProviderPlugin, ProviderAvailability } from './providers/types.ts';

export const BRIDGE_VERSION = '0.1.0';
export const DEFAULT_PORT = 47321;

export interface BridgeServerOptions {
  providers: readonly BridgeProviderPlugin[];
  devices: DeviceStore;
  pairing: PairingCodes;
  /** Read per request. `undefined`: every game may call. */
  allowedGames?: () => readonly string[] | undefined;
  /** Calls per minute, per device and per game. Default 20. */
  callsPerMinute?: number;
  /** Pair attempts per minute, all callers together. Default 10. */
  pairsPerMinute?: number;
  /** Max characters of messages + schema. Default 32 000. */
  maxPromptChars?: number;
  /** Per call, including the wait for a slot. Default 60 000. */
  timeoutMs?: number;
  /** Concurrent CLI children. Default 2. */
  concurrency?: number;
  /** Fixed wait before a failed pairing or token answer. Default 400. */
  failDelayMs?: number;
  /** How long a provider availability probe is reused. Default 60 000. */
  availabilityTtlMs?: number;
  now?: () => number;
  log?: (line: string) => void;
}

export interface BridgeHandler {
  handle(req: IncomingMessage, res: ServerResponse): void;
  /** Abort in-flight calls of devices that are no longer paired (revoked from another terminal). */
  reconcileRevocations(): number;
  /** Abort every in-flight call (shutdown); each child's tree is killed. */
  abortAll(): void;
  inFlight(): number;
}

interface Flight {
  deviceId: string;
  controller: AbortController;
  revoked: boolean;
}

const IPV4_PRIVATE = [/^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./];

/** Loopback or a private / link-local address: the only peers the bridge talks to. */
export function isAdmittedPeer(address: string | undefined): boolean {
  if (address === undefined) return false;
  const a = address.toLowerCase().replace(/^::ffff:/, '');
  if (a === '::1') return true;
  if (IPV4_PRIVATE.some((re) => re.test(a))) return true;
  return /^f[cd][0-9a-f]{2}:/.test(a) || /^fe[89ab][0-9a-f]:/.test(a);
}

function bearer(req: IncomingMessage): string | undefined {
  const h = req.headers.authorization;
  const m = typeof h === 'string' ? /^Bearer\s+(\S+)$/i.exec(h) : null;
  return m ? m[1] : undefined;
}

function cors(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', typeof origin === 'string' ? origin : '*');
  res.setHeader('Vary', 'Origin');
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function badRequest(res: ServerResponse, issues: ParseIssue[], status = 400): void {
  send(res, status, { pof: BRIDGE_PROTOCOL, error: 'bad-request', issues });
}

function readBody(req: IncomingMessage, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; issue: ParseIssue; status: number }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > maxBytes && !done) {
        done = true;
        resolve({ ok: false, status: 413, issue: { path: '', message: `body exceeds ${maxBytes} bytes` } });
        req.resume();
      } else if (!done) chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      try {
        resolve({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown });
      } catch {
        resolve({ ok: false, status: 400, issue: { path: '', message: 'body is not valid JSON' } });
      }
    });
    req.on('error', () => {
      if (!done) {
        done = true;
        resolve({ ok: false, status: 400, issue: { path: '', message: 'body could not be read' } });
      }
    });
  });
}

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function createBridgeHandler(opts: BridgeServerOptions): BridgeHandler {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? (() => undefined);
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const maxPromptChars = opts.maxPromptChars ?? 32_000;
  const failDelayMs = opts.failDelayMs ?? 400;
  const availabilityTtlMs = opts.availabilityTtlMs ?? 60_000;
  const calls = new SlidingWindowLimiter(opts.callsPerMinute ?? 20, 60_000, now);
  const pairs = new SlidingWindowLimiter(opts.pairsPerMinute ?? 10, 60_000, now);
  const slots = new Semaphore(opts.concurrency ?? 2);
  const flights = new Map<string, Flight>();
  const availability = new Map<string, { at: number; value: Promise<ProviderAvailability> }>();

  function availabilityOf(p: BridgeProviderPlugin): Promise<ProviderAvailability> {
    const hit = availability.get(p.id);
    if (hit && now() - hit.at < availabilityTtlMs) return hit.value;
    const value = p.available().catch((e: unknown) => ({ ok: false, detail: String(e).slice(0, 200) }));
    availability.set(p.id, { at: now(), value });
    return value;
  }

  function deviceOf(req: IncomingMessage): DeviceRecord | undefined {
    const token = bearer(req);
    return token === undefined ? undefined : opts.devices.findByToken(token);
  }

  async function status(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const providers = await Promise.all(
      opts.providers.map(async (p) => {
        const a = await availabilityOf(p);
        return { id: p.id, available: a.ok, detail: a.detail.slice(0, 200) };
      }),
    );
    const body: BridgeStatus = { pof: BRIDGE_PROTOCOL, version: BRIDGE_VERSION, providers, paired: deviceOf(req) !== undefined };
    send(res, 200, body);
  }

  async function pair(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readBody(req, 4096);
    if (!body.ok) return badRequest(res, [body.issue], body.status);
    const parsed = runParse(BridgePairRequestSchema, body.value);
    if (!parsed.ok) return badRequest(res, parsed.issues);
    const refuse = async (reason: 'bad-code' | 'expired' | 'too-many-tries', status: number): Promise<void> => {
      await delay(failDelayMs);
      log(`pair refused (${reason}) from ${req.socket.remoteAddress ?? '?'}`);
      const r: BridgePairResponse = { pof: BRIDGE_PROTOCOL, ok: false, reason };
      send(res, status, r);
    };
    if (!pairs.takeAll(['pair']).ok) return refuse('too-many-tries', 429);
    const verdict = opts.pairing.attempt(parsed.value.code);
    if (verdict !== 'ok') return refuse(verdict, 401);
    const { record, token, dropped } = opts.devices.add(parsed.value.deviceName);
    log(`paired device "${record.name}" (${record.id}), token expires ${record.expiresAt}`);
    for (const d of dropped) log(`device cap reached: unpaired oldest device "${d.name}" (${d.id})`);
    const r: BridgePairResponse = { pof: BRIDGE_PROTOCOL, ok: true, token };
    send(res, 200, r);
  }

  function refusal(res: ServerResponse, status: number, reason: Extract<BridgeAiResponse, { ok: false }>['reason'], detail?: string, headers?: Record<string, string>): void {
    const body: BridgeAiResponse = { pof: BRIDGE_PROTOCOL, ok: false, reason };
    if (detail !== undefined) body.detail = detail.slice(0, 500);
    send(res, status, body, headers);
  }

  async function ai(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const device = deviceOf(req);
    if (device === undefined) {
      req.resume();
      await delay(failDelayMs);
      return refusal(res, 401, 'not-granted', 'this device is not paired (pair with the code the bridge prints)');
    }
    const body = await readBody(req, maxPromptChars * 4 + 65_536);
    if (!body.ok) return badRequest(res, [body.issue], body.status);
    const parsed = parseBridgeAiRequest(body.value);
    if (!parsed.ok) return badRequest(res, parsed.issues);
    const call = parsed.value;
    const allow = opts.allowedGames?.();
    if (allow !== undefined && !allow.includes(call.gameId)) {
      log(`refused ${call.gameId}/${call.capability}: game not on the allow list`);
      return refusal(res, 403, 'not-granted', `game "${call.gameId}" is not allowed on this bridge`);
    }
    const chars = promptChars(call);
    if (chars > maxPromptChars) {
      return badRequest(res, [{ path: 'input.messages', message: `prompt is ${chars} characters; the limit is ${maxPromptChars}` }], 413);
    }
    const take = calls.takeAll([`device:${device.id}`, `game:${call.gameId}`]);
    if (!take.ok) {
      const secs = Math.ceil(take.retryAfterMs / 1000);
      log(`refused ${call.gameId}/${call.capability}: rate cap (retry in ${secs}s)`);
      return refusal(res, 429, 'budget-exhausted', `rate cap reached; retry in ${secs}s`, { 'Retry-After': String(secs) });
    }
    const candidates = call.provider === undefined ? opts.providers : opts.providers.filter((p) => p.id === call.provider);
    let provider: BridgeProviderPlugin | undefined;
    for (const p of candidates) {
      if ((await availabilityOf(p)).ok) {
        provider = p;
        break;
      }
    }
    if (provider === undefined) {
      return refusal(res, 503, 'no-provider', call.provider === undefined ? 'no subscription CLI is available' : `${call.provider} is not available`);
    }

    const id = randomUUID();
    const flight: Flight = { deviceId: device.id, controller: new AbortController(), revoked: false };
    flights.set(id, flight);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      flight.controller.abort();
    }, timeoutMs);
    res.on('close', () => {
      if (!res.writableFinished) flight.controller.abort();
    });
    const started = now();
    let release: (() => void) | undefined;
    try {
      release = await slots.acquire(flight.controller.signal);
      let result: BridgeAiResponse | undefined;
      if (release !== undefined) {
        result = await provider.run(call, flight.controller.signal).catch((e: unknown): BridgeAiResponse => ({
          pof: BRIDGE_PROTOCOL, ok: false, reason: 'provider-error', detail: String(e).slice(0, 500),
        }));
      }
      const ms = now() - started;
      if (timedOut) {
        log(`${call.gameId}/${call.capability} via ${provider.id}: timeout after ${ms} ms (child killed)`);
        return refusal(res, 504, 'timeout', `no answer within ${timeoutMs} ms`);
      }
      if (flight.revoked) return refusal(res, 401, 'not-granted', 'this device was unpaired during the call');
      if (result === undefined) return refusal(res, 503, 'provider-error', 'cancelled before a slot was free');
      const checked = BridgeAiResponseSchema.safeParse(result);
      if (!checked.success) return refusal(res, 502, 'provider-error', 'the provider produced an invalid response');
      const r = checked.data;
      if (r.ok) {
        log(`${call.gameId}/${call.capability} via ${r.provider} (${r.model}) device ${device.id}: ` +
          `in ${r.usage.inputTokens ?? '?'} / out ${r.usage.outputTokens ?? '?'} tokens, ${ms} ms`);
        return send(res, 200, r);
      }
      log(`${call.gameId}/${call.capability} via ${provider.id}: ${r.reason}${r.detail ? ` (${r.detail.slice(0, 120)})` : ''}`);
      return send(res, r.reason === 'provider-error' ? 502 : 503, r);
    } finally {
      clearTimeout(timer);
      release?.();
      flights.delete(id);
    }
  }

  return {
    handle(req, res) {
      if (!isAdmittedPeer(req.socket.remoteAddress)) {
        res.writeHead(403).end();
        req.resume();
        return;
      }
      cors(req, res);
      const path = (req.url ?? '').split('?')[0];
      if (req.method === 'OPTIONS') {
        const headers: Record<string, string> = {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Max-Age': '600',
        };
        if (req.headers['access-control-request-private-network'] === 'true') {
          headers['Access-Control-Allow-Private-Network'] = 'true';
        }
        res.writeHead(204, headers).end();
        return;
      }
      const route =
        req.method === 'GET' && path === '/pof-bridge/status' ? status
        : req.method === 'POST' && path === '/pof-bridge/pair' ? pair
        : req.method === 'POST' && path === '/pof-bridge/ai' ? ai
        : undefined;
      if (route === undefined) {
        req.resume();
        send(res, 404, { pof: BRIDGE_PROTOCOL, error: 'not-found' });
        return;
      }
      route(req, res).catch((e: unknown) => send(res, 500, { pof: BRIDGE_PROTOCOL, error: 'internal', detail: String(e).slice(0, 200) }));
    },
    reconcileRevocations() {
      const live = new Set(opts.devices.list().map((d) => d.id));
      let n = 0;
      for (const f of flights.values()) {
        if (!live.has(f.deviceId) && !f.revoked) {
          f.revoked = true;
          f.controller.abort();
          n += 1;
        }
      }
      return n;
    },
    abortAll() {
      for (const f of flights.values()) f.controller.abort();
    },
    inFlight: () => flights.size,
  };
}

export interface RunningBridge {
  /** `http://host:port` per bound address. */
  urls: string[];
  port: number;
  handler: BridgeHandler;
  close(): Promise<void>;
}

/** Listen on each host (same port), and sweep revocations every `revocationSweepMs` (default 2 s). */
export async function startBridgeServer(
  opts: BridgeServerOptions & { port?: number; hosts?: readonly string[]; revocationSweepMs?: number },
): Promise<RunningBridge> {
  const handler = createBridgeHandler(opts);
  const hosts = opts.hosts ?? ['127.0.0.1'];
  const servers: Server[] = [];
  let port = opts.port ?? DEFAULT_PORT;
  try {
    for (const host of hosts) {
      const s = createServer((req, res) => handler.handle(req, res));
      await new Promise<void>((resolve, reject) => {
        s.once('error', reject);
        s.listen(port, host, () => resolve());
      });
      port = (s.address() as AddressInfo).port; // port 0 binds the first host to a free port, the rest to the same
      servers.push(s);
    }
  } catch (e) {
    await Promise.all(servers.map((s) => new Promise((r) => s.close(() => r(undefined)))));
    throw e;
  }
  const sweep = setInterval(() => handler.reconcileRevocations(), opts.revocationSweepMs ?? 2000);
  sweep.unref();
  return {
    urls: hosts.map((h) => `http://${h.includes(':') ? `[${h}]` : h}:${port}`),
    port,
    handler,
    close: async () => {
      clearInterval(sweep);
      handler.abortAll();
      await Promise.all(
        servers.map((s) => new Promise<void>((r) => {
          s.closeAllConnections();
          s.close(() => r());
        })),
      );
    },
  };
}
