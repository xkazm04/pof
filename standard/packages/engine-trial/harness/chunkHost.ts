/**
 * The host page's three services for the sandboxed world frame (D15). The frame is an opaque origin with no storage
 * and cannot read `/world/` (the server sends it without a CORS header), so it asks this page for every byte; this
 * page fetches from the same-origin server, verifies, and posts the answer back.
 *
 *  - chunks (`serveChunks`): a `ChunkRequest` (`@pof-std/engine-stream`) is one HTTP request for
 *    `/world/blobs/<sha256[0..2]>/<sha256>`: the whole blob, whose sha256 must match, or with a range a `Range` header,
 *    a 206 of exactly that many bytes and each listed level's sha256 matching. The bytes are transferred. Refusals:
 *    `missing` (404 or a network error), `hash`, `range` (any answer but a 206 of the right length).
 *  - documents (`serveDocs`): `{ kind: 'pof.doc-request', id, path, sha256? }` for `world.json`, the catalog the
 *    world names, or a shard the catalog names (anything else is refused `missing`), answered with the text after
 *    the sha256 is checked when one is given.
 *  - references (`serveRefs`): `{ kind: 'pof.ref-request', id, path }` for a file under the world's `.refs/`,
 *    answered with its bytes (transferred) or `missing`.
 *
 * Each service answers only a message whose `source` is the frame's window and whose `origin` is `'null'`. A message
 * of a service's kind that fails either check, or does not have the service's shape, is ignored and counted. The
 * message types and guards are exported for the frame's clients (`worldClient.ts`). No top-level side effect.
 */
import { isChunkRequest, type ChunkReply, type ChunkRequest } from '@pof-std/engine-stream';

export interface DocRequest { kind: 'pof.doc-request'; id: number; path: string; sha256?: string }
export type DocReply =
  | { kind: 'pof.doc-reply'; id: number; ok: true; text: string }
  | { kind: 'pof.doc-reply'; id: number; ok: false; reason: 'missing' | 'hash'; detail: string };
export interface RefRequest { kind: 'pof.ref-request'; id: number; path: string }
export type RefReply =
  | { kind: 'pof.ref-reply'; id: number; ok: true; bytes: ArrayBuffer }
  | { kind: 'pof.ref-reply'; id: number; ok: false; reason: 'missing'; detail: string };

/**
 * What a service did: requests answered (refusals included), bytes delivered, refusals, messages ignored, and the work
 * it did for them, timed here, where it happens.
 */
export interface ServiceCounters {
  requests: number;
  bytes: number;
  refused: number;
  ignored: number;
  /**
   * Work, in milliseconds: every answered request's HTTP time, from its `fetch` call to its body in hand, summed. It
   * holds the browser's own queueing of the request (a browser opens a limited number of connections to one host, so
   * with more requests in flight a request waits for a socket inside `fetch`), the server's read and the loopback
   * transfer. It holds none of the frame's event-loop waiting and none of the message hand-off between the two pages.
   * Requests overlap (the frame keeps up to its pipeline's concurrency in flight), so the sum can exceed elapsed time.
   */
  fetchMs: number;
  /** Work, in milliseconds: every answered request's sha256 checks (`crypto.subtle.digest`), summed the same way. */
  verifyMs: number;
}
export interface HostServices { chunks: ServiceCounters; docs: ServiceCounters; refs: ServiceCounters }

/**
 * The world frame's progress message (`worldClient.ts` `postProgress`): where a mode is and what it awaits. It is not a
 * result: the host keeps only the last one, so a page that never answers still says where it stopped.
 */
export const PROGRESS_KIND = 'pof.trial-world-progress';
export interface WorldProgress {
  kind: typeof PROGRESS_KIND;
  mode: string;
  /** The stage, in words: `open: executor init`, `route: pass 2 route-041 settle`, `timed: traverse`. */
  stage: string;
  /** More about the stage (ticks so far, what is pending), when there is any. */
  detail?: string;
  /** Milliseconds since the frame's time origin when it was posted. */
  at: number;
}
export function isWorldProgress(v: unknown): v is WorldProgress {
  return isRecord(v) && v.kind === PROGRESS_KIND && typeof v.mode === 'string' && typeof v.stage === 'string' && typeof v.at === 'number'
    && (!('detail' in v) || typeof v.detail === 'string');
}

/** The message kinds of the three services: the host's own result listener leaves them to the services. */
export const SERVICE_KINDS: ReadonlySet<string> = new Set(['pof.chunk-request', 'pof.doc-request', 'pof.ref-request']);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isSha256 = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const onlyKeys = (v: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(v).every((k) => keys.includes(k));
/**
 * A relative path of plain segments: no empty, `.` or `..` segment, and no `%`, backslash, NUL, tab, line feed or
 * carriage return anywhere, so no escape (`%2e%2e`, `..%2f`) can turn into a separator or a parent segment once a URL
 * parser or the server decodes it, and no character the URL parser removes (a tab or a line break inside `.<tab>.`)
 * can leave a `..` behind.
 */
const isPlainPath = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 512 && !/[%\\\0\t\n\r]/.test(v) && v.split('/').every((s) => s !== '' && s !== '.' && s !== '..');

/**
 * The URL of `rel` under the service's `prefix` (a server path such as `/world/.refs/`), or undefined. The path rule of
 * all three services: `rel` must be a plain path (`isPlainPath`), and after the URL parser has normalised it the
 * pathname must still start with `prefix`.
 */
export function serviceUrl(baseUrl: string, prefix: string, rel: string): URL | undefined {
  if (!isPlainPath(rel)) return undefined;
  const url = new URL(`.${prefix}${rel}`, new URL('/', baseUrl));
  return url.pathname.startsWith(prefix) && url.pathname.length > prefix.length ? url : undefined;
}

export function isDocRequest(v: unknown): v is DocRequest {
  return isRecord(v) && v.kind === 'pof.doc-request' && onlyKeys(v, ['kind', 'id', 'path', 'sha256']) && isId(v.id) && typeof v.path === 'string'
    && (!('sha256' in v) || isSha256(v.sha256));
}
export function isDocReply(v: unknown): v is DocReply {
  if (!isRecord(v) || v.kind !== 'pof.doc-reply' || !isId(v.id)) return false;
  if (v.ok === true) return typeof v.text === 'string';
  return v.ok === false && (v.reason === 'missing' || v.reason === 'hash') && typeof v.detail === 'string';
}
export function isRefRequest(v: unknown): v is RefRequest {
  return isRecord(v) && v.kind === 'pof.ref-request' && onlyKeys(v, ['kind', 'id', 'path']) && isId(v.id) && typeof v.path === 'string';
}
export function isRefReply(v: unknown): v is RefReply {
  if (!isRecord(v) || v.kind !== 'pof.ref-reply' || !isId(v.id)) return false;
  if (v.ok === true) return Object.prototype.toString.call(v.bytes) === '[object ArrayBuffer]';
  return v.ok === false && v.reason === 'missing' && typeof v.detail === 'string';
}

/** The lowercase hex sha256 of `bytes`. */
export async function sha256Hex(bytes: BufferSource): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

const counters = (): ServiceCounters => ({ requests: 0, bytes: 0, refused: 0, ignored: 0, fetchMs: 0, verifyMs: 0 });
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** One request's work, timed where it happens: `fetch(f)` and `verify(f)` run `f` and add its wall time to their sum. */
interface Stopwatch {
  fetch<T>(f: () => Promise<T>): Promise<T>;
  verify<T>(f: () => Promise<T>): Promise<T>;
  fetchMs: number;
  verifyMs: number;
}
function stopwatch(): Stopwatch {
  const w: Stopwatch = {
    fetchMs: 0, verifyMs: 0,
    async fetch(f) {
      const t0 = performance.now();
      try {
        return await f();
      } finally {
        w.fetchMs += performance.now() - t0;
      }
    },
    async verify(f) {
      const t0 = performance.now();
      try {
        return await f();
      } finally {
        w.verifyMs += performance.now() - t0;
      }
    },
  };
  return w;
}

/**
 * Listens for one service's requests from `frame`. `kind` is the request kind; `valid` its guard; `answer` does the
 * work, timing its HTTP and its hashing on the stopwatch it is given, and returns the reply and the buffers to
 * transfer. A message of `kind` from anywhere else, or malformed, is counted as ignored and gets no reply.
 */
function listen<R extends { id: number }>(
  frame: Window, kind: string, valid: (v: unknown) => v is R, c: ServiceCounters,
  answer: (r: R, t: Stopwatch) => Promise<{ reply: { ok: boolean }; transfer?: Transferable[]; bytes?: number }>,
  failed: (r: R, detail: string) => { ok: false },
): void {
  window.addEventListener('message', (e: MessageEvent) => {
    const data: unknown = e.data;
    if (!isRecord(data) || data.kind !== kind) return;
    if (e.source === null || e.source !== frame || e.origin !== 'null' || !valid(data)) {
      c.ignored++;
      return;
    }
    const t = stopwatch();
    // A body that fails mid-read, or any other throw, is answered as a refusal instead of leaving the frame to time out.
    void answer(data, t).catch((e: unknown) => ({ reply: failed(data, message(e)), transfer: [], bytes: 0 })).then(({ reply, transfer, bytes }) => {
      c.requests++;
      c.fetchMs += t.fetchMs;
      c.verifyMs += t.verifyMs;
      if (!reply.ok) c.refused++;
      else c.bytes += bytes ?? 0;
      // The frame is an opaque origin: '*' is the only target origin that reaches it; `source` was checked above.
      frame.postMessage(reply, '*', transfer ?? []);
    });
  });
}

/** Answers `ChunkRequest`s from `frame` with one HTTP request each; `baseUrl` is the trial server's URL. */
export function serveChunks(frame: Window, baseUrl: string): ServiceCounters {
  const c = counters();
  listen<ChunkRequest>(frame, 'pof.chunk-request', isChunkRequest, c, async (r, t) => {
    const refuse = (reason: 'missing' | 'hash' | 'range', detail: string) => ({ reply: { kind: 'pof.chunk-reply', id: r.id, ok: false, reason, detail } satisfies ChunkReply });
    // The sha256 is 64 lowercase hex characters (the guard), so the path is plain; the prefix rule still applies.
    const url = serviceUrl(baseUrl, '/world/blobs/', `${r.sha256.slice(0, 2)}/${r.sha256}`);
    if (url === undefined) return refuse('missing', `${r.sha256}: not a blob path`);
    let res: Response;
    try {
      res = await t.fetch(() => fetch(url, r.range ? { headers: { range: `bytes=${r.range.offset}-${r.range.offset + r.range.bytes - 1}` } } : {}));
    } catch (e) {
      return refuse('missing', `${r.sha256}: ${message(e)}`);
    }
    if (res.status === 404) return refuse('missing', `${r.sha256}: not found`);
    if (r.range) {
      const range = r.range;
      if (res.status !== 206) return refuse('range', `${r.sha256}: asked for ${range.bytes} bytes at ${range.offset}, the server answered ${res.status}`);
      const buf = await t.fetch(() => res.arrayBuffer());
      if (buf.byteLength !== range.bytes) return refuse('range', `${r.sha256}: asked for ${range.bytes} bytes at ${range.offset}, got ${buf.byteLength}`);
      for (const l of range.levels) {
        const got = await t.verify(() => sha256Hex(new Uint8Array(buf, l.offset - range.offset, l.bytes)));
        if (got !== l.sha256) return refuse('hash', `${r.sha256}: the level at ${l.offset} hashes to ${got}, not ${l.sha256}`);
      }
      return { reply: { kind: 'pof.chunk-reply', id: r.id, ok: true, bytes: buf } satisfies ChunkReply, transfer: [buf], bytes: buf.byteLength };
    }
    if (!res.ok) return refuse('missing', `${r.sha256}: the server answered ${res.status}`);
    const buf = await t.fetch(() => res.arrayBuffer());
    const got = await t.verify(() => sha256Hex(buf));
    if (got !== r.sha256) return refuse('hash', `${r.sha256}: the blob hashes to ${got}`);
    return { reply: { kind: 'pof.chunk-reply', id: r.id, ok: true, bytes: buf } satisfies ChunkReply, transfer: [buf], bytes: buf.byteLength };
  }, (r, detail) => ({ kind: 'pof.chunk-reply', id: r.id, ok: false, reason: 'missing', detail: `${r.sha256}: ${detail}` }) satisfies ChunkReply);
  return c;
}

/**
 * The document paths the world names: `world.json`, its catalog, and the catalog's shards; read on first use and kept
 * once both reads succeeded. A failed read of `world.json` or the catalog is not kept, so the next request reads again.
 */
function documentPaths(baseUrl: string): () => Promise<ReadonlySet<string>> {
  let paths: Promise<ReadonlySet<string>> | undefined;
  const read = async (path: string): Promise<unknown> => {
    const url = serviceUrl(baseUrl, '/world/', path);
    if (url === undefined) return undefined;
    const res = await fetch(url);
    return res.ok ? res.json() : undefined;
  };
  return () => (paths ??= (async () => {
    const out = new Set(['world.json']);
    let complete = false;
    try {
      const world = await read('world.json');
      const catalogPath = isRecord(world) && isRecord(world.catalog) && isPlainPath(world.catalog.path) ? world.catalog.path : undefined;
      if (catalogPath !== undefined) {
        out.add(catalogPath);
        const catalog = await read(catalogPath);
        if (isRecord(catalog) && Array.isArray(catalog.shards)) {
          for (const s of catalog.shards) if (isRecord(s) && isPlainPath(s.path)) out.add(s.path);
          complete = true;
        }
      }
    } catch {
      // A world that cannot be read names nothing more for now; requests for its documents are refused as missing.
    }
    if (!complete) paths = undefined;
    return out;
  })());
}

/** Answers document requests from `frame`: only the documents the world names, the sha256 checked when given. */
export function serveDocs(frame: Window, baseUrl: string): ServiceCounters {
  const c = counters();
  const allowed = documentPaths(baseUrl);
  listen<DocRequest>(frame, 'pof.doc-request', isDocRequest, c, async (r, t) => {
    const refuse = (reason: 'missing' | 'hash', detail: string) => ({ reply: { kind: 'pof.doc-reply', id: r.id, ok: false, reason, detail } satisfies DocReply });
    if (!(await allowed()).has(r.path)) return refuse('missing', `${r.path}: not a document of this world`);
    const url = serviceUrl(baseUrl, '/world/', r.path);
    if (url === undefined) return refuse('missing', `${r.path}: not a plain relative path`);
    let buf: ArrayBuffer;
    try {
      const res = await t.fetch(() => fetch(url));
      if (!res.ok) return refuse('missing', `${r.path}: the server answered ${res.status}`);
      buf = await t.fetch(() => res.arrayBuffer());
    } catch (e) {
      return refuse('missing', `${r.path}: ${message(e)}`);
    }
    if (r.sha256 !== undefined) {
      const got = await t.verify(() => sha256Hex(buf));
      if (got !== r.sha256) return refuse('hash', `${r.path} hashes to ${got}, not ${r.sha256}`);
    }
    return { reply: { kind: 'pof.doc-reply', id: r.id, ok: true, text: new TextDecoder().decode(buf) } satisfies DocReply, bytes: buf.byteLength };
  }, (r, detail) => ({ kind: 'pof.doc-reply', id: r.id, ok: false, reason: 'missing', detail: `${r.path}: ${detail}` }) satisfies DocReply);
  return c;
}

/** Answers reference requests from `frame` with the bytes of `.refs/<path>`, or `missing`. */
export function serveRefs(frame: Window, baseUrl: string): ServiceCounters {
  const c = counters();
  listen<RefRequest>(frame, 'pof.ref-request', isRefRequest, c, async (r, t) => {
    const refuse = (detail: string) => ({ reply: { kind: 'pof.ref-reply', id: r.id, ok: false, reason: 'missing', detail } satisfies RefReply });
    const url = serviceUrl(baseUrl, '/world/.refs/', r.path);
    if (url === undefined) return refuse(`${r.path}: not a plain relative path under .refs/`);
    try {
      const res = await t.fetch(() => fetch(url));
      if (!res.ok) return refuse(`${r.path}: the server answered ${res.status}`);
      const buf = await t.fetch(() => res.arrayBuffer());
      return { reply: { kind: 'pof.ref-reply', id: r.id, ok: true, bytes: buf } satisfies RefReply, transfer: [buf], bytes: buf.byteLength };
    } catch (e) {
      return refuse(`${r.path}: ${message(e)}`);
    }
  }, (r, detail) => ({ kind: 'pof.ref-reply', id: r.id, ok: false, reason: 'missing', detail: `${r.path}: ${detail}` }) satisfies RefReply);
  return c;
}

/** Starts the three services for `frame`. */
export function serveWorld(frame: Window, baseUrl: string): HostServices {
  return { chunks: serveChunks(frame, baseUrl), docs: serveDocs(frame, baseUrl), refs: serveRefs(frame, baseUrl) };
}
