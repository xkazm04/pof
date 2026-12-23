/**
 * Thin HTTP client for the running PoF Next.js backend.
 *
 * pof-mcp is a thin adapter: every tool proxies to an existing PoF route and this
 * client unwraps the standard `{ success, data } / { success, error }` envelope
 * (mirroring the app's own `tryApiFetch`). It never imports PoF internals — the
 * backend is the source of truth.
 *
 * The transport is `node:http`, not `fetch`: Node's fetch gives up on the response headers
 * after 300 s with no way to raise it. Every call has a deadline of its own instead
 * (`CallOptions.timeoutMs`), and a cancelled call lets go of the socket at once.
 */
import http from 'node:http';
import https from 'node:https';

export class PofApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'PofApiError';
  }
}

export interface CallOptions {
  /** How long to wait for the whole answer. Set it above the route's own limit when that passes the default. */
  timeoutMs?: number;
  /** Ends the wait: the client cancelled the call, or is gone. */
  signal?: AbortSignal;
}

/** The same client for one call: every request a handler makes ends when `signal` does. */
export function cancellable(pof: PofClient, signal: AbortSignal): PofClient {
  return {
    get: (path, opts) => pof.get(path, { signal, ...opts }),
    post: (path, body, opts) => pof.post(path, body, { signal, ...opts }),
  };
}

export interface PofClient {
  get<T = unknown>(path: string, opts?: CallOptions): Promise<T>;
  post<T = unknown>(path: string, body: unknown, opts?: CallOptions): Promise<T>;
}

/** The wait for a route that states no longer one. */
export const DEFAULT_CALL_MS = 300_000;

/** The port every Poof document starts it on; plain `npm run dev` takes 3000, where other tools often live. */
const DEFAULT_ORIGIN = 'http://127.0.0.1:3001';

/**
 * Where Poof runs: POF_APP_ORIGIN, then POOF_APP_ORIGIN, then PORT, then the documented default. The inbox hook
 * (`hooks/poof-inbox-hook.mjs`) reads the same two variables and default. POF_APP_ORIGIN wins here because it is what
 * a client's config and the app itself set for this one server; the other may be shell-wide.
 */
export function originFromEnv(env: Record<string, string | undefined> = process.env): string {
  const stated = env.POF_APP_ORIGIN || env.POOF_APP_ORIGIN;
  if (stated) return stated.replace(/\/+$/, '');
  if (env.PORT) return `http://127.0.0.1:${env.PORT}`;
  return DEFAULT_ORIGIN;
}

/**
 * Request headers for every call. When `POF_OPERATOR_TOKEN` is set the backend's
 * `requireOperator` guard answers 401 to a header-less call, so the same token is
 * presented as `x-operator-token`. With no token configured nothing is added.
 */
export function headersFromEnv(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const token = env.POF_OPERATOR_TOKEN;
  return {
    'Content-Type': 'application/json',
    ...(token ? { 'x-operator-token': token } : {}),
  };
}

class DeadlineError extends Error {}

/** One request on its own connection, answered whole or failed within `timeoutMs`. */
function send(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; timeoutMs: number; signal?: AbortSignal },
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    // `agent: false`: a kept-alive socket the server has just closed would read as a dropped call.
    const req = lib.request(url, { method: init.method, headers: init.headers, agent: false, signal: init.signal }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('error', fail);
      res.on('end', () => {
        clearTimeout(timer);
        resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') });
      });
    });
    const fail = (e: Error) => { clearTimeout(timer); reject(e); };
    const timer = setTimeout(() => { fail(new DeadlineError()); req.destroy(); }, init.timeoutMs);
    req.on('error', fail);
    req.end(init.body);
  });
}

/** The codes that mean the connection was open and then lost: the server may have done the work. */
const DROPPED = new Set(['ECONNRESET', 'EPIPE', 'ECONNABORTED']);

/** `npm run dev` alone takes port 3000, so the command names the port that was asked. */
function startCommand(origin: string): string {
  const port = /:(\d+)$/.exec(origin)?.[1];
  return port ? `npm run dev -- -p ${port}` : 'npm run dev';
}

/** Why a request got no answer. The three causes ask for three different next steps. */
function transportError(e: unknown, origin: string, path: string, timeoutMs: number): PofApiError {
  if (e instanceof DeadlineError) {
    return new PofApiError(
      `PoF at ${origin} did not answer ${path} within ${Math.round(timeoutMs / 1000)} s. The server is up and the work may still be running: ` +
        'read its state before you call again, a repeated call can start it twice.',
    );
  }
  const code = (e as { code?: unknown } | null)?.code;
  if (code === 'ABORT_ERR') return new PofApiError(`the call to ${path} was cancelled; work Poof had already started may go on.`);
  const why = typeof code === 'string' ? code : e instanceof Error ? e.message : String(e);
  if (typeof code === 'string' && DROPPED.has(code)) {
    return new PofApiError(
      `PoF at ${origin} closed the connection before answering ${path} (${why}), as it does when it restarts. ` +
        'The work may or may not have been done: read its state before you call again.',
    );
  }
  return new PofApiError(`PoF backend not reachable at ${origin} — start the server (${startCommand(origin)} in the Poof folder) or set POF_APP_ORIGIN. (${why})`);
}

/** An answer no Poof route gives: whose it probably is, and what to change. */
function strangerError(status: number, origin: string, path: string): PofApiError {
  const asked = `${origin} answered HTTP ${status} for ${path.split('?')[0]}`;
  if (status >= 500) {
    return new PofApiError(`${asked} with an error page and no reason. If Poof runs there, its terminal shows what broke (often a compile error).`, status);
  }
  return new PofApiError(
    `${asked}, which is not a Poof answer: another app is on that port, or the running Poof is older than this tool${status === 404 ? ' and lacks that route (restart or update Poof)' : ''}. ` +
      'Check the address where Poof runs and set it as POF_APP_ORIGIN in this MCP server\'s env.',
    status,
  );
}

/** The operator guard's 401, with where the token goes. */
function withTokenHint(message: string, status: number, env: Record<string, string | undefined>): string {
  if (status !== 401 || !message.includes('operator token')) return message;
  const state = env.POF_OPERATOR_TOKEN ? 'is set but is not the one Poof runs with' : 'is not set';
  return `${message}. POF_OPERATOR_TOKEN ${state} in this MCP server's env: ask the owner to set it there and reconnect.`;
}

export function createPofClient(
  origin: string = originFromEnv(),
  env: Record<string, string | undefined> = process.env,
): PofClient {
  async function request<T>(path: string, method: 'GET' | 'POST', body: string | undefined, opts: CallOptions = {}): Promise<T> {
    const timeoutMs = opts.timeoutMs ?? DEFAULT_CALL_MS;
    let res: { status: number; text: string };
    try {
      res = await send(`${origin}${path}`, { method, headers: headersFromEnv(env), body, timeoutMs, signal: opts.signal });
    } catch (e) {
      throw transportError(e, origin, path, timeoutMs);
    }

    let json: unknown;
    try {
      json = JSON.parse(res.text);
    } catch {
      throw strangerError(res.status, origin, path);
    }

    // Unwrap the { success, data/error } envelope used by every PoF route.
    if (json && typeof json === 'object' && 'success' in json) {
      const envelope = json as { success: boolean; data?: unknown; error?: string };
      if (envelope.success) return envelope.data as T;
      throw new PofApiError(withTokenHint(envelope.error || `PoF request failed (HTTP ${res.status})`, res.status, env), res.status);
    }

    if (res.status < 200 || res.status > 299) throw strangerError(res.status, origin, path);
    return json as T;
  }

  return {
    get: (path, opts) => request(path, 'GET', undefined, opts),
    post: (path, body, opts) => request(path, 'POST', JSON.stringify(body), opts),
  };
}
