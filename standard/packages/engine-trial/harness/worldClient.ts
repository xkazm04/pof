/**
 * The frame's side of the hand-off and its decoding, used by `world.ts` and `frame.ts` inside the sandboxed game
 * frame. No top-level side effect.
 *
 *  - `hostChunks`, `hostDocs`, `hostRefs`: clients of the host page's three services (`chunkHost.ts`). Each request is
 *    posted to `parent`; only a reply whose `source` is `parent` is read. A request not answered within `timeoutMs`
 *    (default 30 s) rejects with a message starting `missing: timeout`, so a lost message can never hang the runtime:
 *    the wall clock lives here, not in the runtime.
 *  - `startDecodeWorker`: the decode worker. An opaque origin can start a worker only from a Blob URL it made, and the
 *    worker entry imports modules. A MODULE worker from such a Blob does not start in Chromium (measured: an `error`
 *    event with no message, even for a one-line `postMessage(1)`), while a CLASSIC Blob worker does, in Chromium and
 *    Firefox, and may load modules with dynamic `import()`. So the Blob is a small classic bootstrap
 *    (`decodeBootstrap`) that imports `<server>/worker/decode.ts` and holds the messages that arrive before the entry
 *    has registered its listener, then replays them in order. The two Basis files are fetched from `/codec/` and handed
 *    over in `initDecodeWorker`. A first request with id 0 (an op the worker does not know) proves the worker loaded
 *    and its codec initialised: the codec is built before any request is answered, so the answer carries the codec's
 *    own error if it failed.
 *  - `inProcessDecode`: the same service in the frame's own thread (`decode=inprocess`, for diagnosis only).
 *  - `withDecodeClock`: the same wall clock for decodes (a worker that stops answering fails its request), and
 *    `postProgress`: the frame's progress messages, which the host keeps so a silent page can be diagnosed.
 *  - `fixture`, `fixtureTextures`: the six texture fixtures from `/fixtures/textures/`, decoded for a target, as the
 *    conformance scene's real texels.
 */
import type { TextureResource } from '@pof-std/contracts';
import type { ConformanceTextures, FixtureTexture, TextureTarget } from '@pof-std/engine-render3d';
import {
  chunkError, connectDecodeWorker, createDecodeService, createTextureCodec, initDecodeWorker, isChunkReply,
  type ChunkRequest, type ChunkSource, type CodecBinaries, type DecodeService,
} from '@pof-std/engine-stream';
import { PROGRESS_KIND, isDocReply, isRefReply, type DocRequest, type RefRequest, type WorldProgress } from './chunkHost.ts';

export const DEFAULT_TIMEOUT_MS = 30_000;
/** How long the decode worker has to load its modules and its codec before it counts as not started. */
export const WORKER_START_MS = 20_000;

export interface DocClient { get(path: string, sha256?: string): Promise<string> }
export interface RefClient { get(path: string): Promise<Uint8Array> }

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Tells the host page where the mode is and what it awaits (`chunkHost.ts` `WorldProgress`). The host keeps the last
 * message, so a page that never answers still says where it stopped. Never throws and never fails a run.
 */
export function postProgress(stage: string, detail?: string): void {
  try {
    const mode = new URLSearchParams(location.search).get('mode') ?? '';
    const m: WorldProgress = { kind: PROGRESS_KIND, mode, stage, at: performance.now(), ...(detail === undefined ? {} : { detail }) };
    parent.postMessage(m, '*');
  } catch {
    // Progress is diagnosis only.
  }
}

/** `postProgress`, at most once every `everyMs`: for loops that tick or draw many times a second. */
export function progressEvery(everyMs = 1000): (stage: string, detail?: () => string) => void {
  let last = -Infinity;
  return (stage, detail) => {
    const now = performance.now();
    if (now - last < everyMs) return;
    last = now;
    postProgress(stage, detail?.());
  };
}

/**
 * `service` with the chunk clients' wall clock: a decode not answered within `timeoutMs` rejects with a message
 * starting `decode: timeout`, so a worker that stops answering fails its request (which the runtime counts and tries
 * again) instead of leaving a tick to await it for ever. A late answer is dropped.
 */
export function withDecodeClock(service: DecodeService, timeoutMs = DEFAULT_TIMEOUT_MS): DecodeService {
  const timed = <T>(what: string, p: Promise<T>): Promise<T> => new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`decode: timeout: the decode service did not answer ${what} within ${timeoutMs} ms`)), timeoutMs);
    p.then((v) => {
      clearTimeout(timer);
      resolve(v);
    }, (e: unknown) => {
      clearTimeout(timer);
      reject(e instanceof Error ? e : new Error(String(e)));
    });
  });
  return {
    texture: (range, whole, d, base, target) => timed(`texture ${d.sha256} from level ${base}`, service.texture(range, whole, d, base, target)),
    mesh: (blob, d) => timed(`mesh ${d.sha256}`, service.mesh(blob, d)),
    terrain: (blob, d, o) => timed(`heightfield ${d.sha256}`, service.terrain(blob, d, o)),
    close: () => service.close(),
  };
}

/**
 * One request/reply channel to the parent: posts `build(id)`, resolves with `read(reply)` for the reply carrying that
 * id that `accepts`, rejects after `timeoutMs` with `missing: timeout: <what>`, and at once when `signal` aborts; an
 * answer that comes later is dropped.
 */
function channel<R extends { id: number }>(accepts: (v: unknown) => v is R, timeoutMs: number) {
  let next = 1;
  const pending = new Map<number, (r: R) => void>();
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== parent || !accepts(e.data)) return;
    const done = pending.get(e.data.id);
    if (done === undefined) return;
    pending.delete(e.data.id);
    done(e.data);
  });
  return <T>(what: string, build: (id: number) => unknown, read: (r: R) => T, signal?: AbortSignal): Promise<T> => {
    const id = next++;
    return new Promise<T>((resolve, reject) => {
      signal?.addEventListener('abort', () => {
        // Answered, timed out or given up: only the first counts.
        if (!pending.delete(id)) return;
        clearTimeout(timer);
        reject(new Error(`missing: given up: ${what} is not wanted any more`));
      }, { once: true });
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`missing: timeout: the host did not answer ${what} within ${timeoutMs} ms`));
      }, timeoutMs);
      pending.set(id, (r) => {
        clearTimeout(timer);
        try {
          resolve(read(r));
        } catch (e) {
          reject(e instanceof Error ? e : new Error(String(e)));
        }
      });
      parent.postMessage(build(id), '*');
    });
  };
}

/** A ChunkSource whose bytes come from the host page's chunk service. */
export function hostChunks(timeoutMs = DEFAULT_TIMEOUT_MS): ChunkSource {
  const ask = channel(isChunkReply, timeoutMs);
  return {
    get(sha256, range, signal) {
      const request = (id: number): ChunkRequest => ({ kind: 'pof.chunk-request', id, sha256, ...(range === undefined ? {} : { range }) });
      return ask(`chunk ${sha256}`, request, (r) => {
        if (!r.ok) throw chunkError(r.reason, r.detail);
        return new Uint8Array(r.bytes);
      }, signal);
    },
  };
}

/** The host page's document service: the text of `world.json`, the catalog or a shard. */
export function hostDocs(timeoutMs = DEFAULT_TIMEOUT_MS): DocClient {
  const ask = channel(isDocReply, timeoutMs);
  return {
    get(path, sha256) {
      const request = (id: number): DocRequest => ({ kind: 'pof.doc-request', id, path, ...(sha256 === undefined ? {} : { sha256 }) });
      return ask(`document ${path}`, request, (r) => {
        if (!r.ok) throw new Error(`${r.reason}: ${r.detail}`);
        return r.text;
      });
    },
  };
}

/** The host page's reference service: the bytes of a file under the world's `.refs/`. */
export function hostRefs(timeoutMs = DEFAULT_TIMEOUT_MS): RefClient {
  const ask = channel(isRefReply, timeoutMs);
  return {
    get(path) {
      const request = (id: number): RefRequest => ({ kind: 'pof.ref-request', id, path });
      return ask(`reference ${path}`, request, (r) => {
        if (!r.ok) throw new Error(`${r.reason}: ${r.detail}`);
        return new Uint8Array(r.bytes);
      });
    },
  };
}

/** An absolute URL on the trial server (the frame's own URL is http even though its origin is opaque). */
const serverUrl = (path: string): string => new URL(path, location.href).href;

async function fetchOk(path: string): Promise<Response> {
  const res = await fetch(serverUrl(path));
  if (!res.ok) throw new Error(`${path}: the server answered ${res.status}`);
  return res;
}

/** three's two Basis files, fetched from `/codec/`. */
export async function codecBinaries(): Promise<CodecBinaries> {
  const [script, wasm] = await Promise.all([fetchOk('/codec/basis_transcoder.js'), fetchOk('/codec/basis_transcoder.wasm')]);
  return { basisScript: await script.text(), basisWasm: new Uint8Array(await wasm.arrayBuffer()) };
}

export interface DecodeWorker { service: DecodeService; worker: Worker; close(): void }

/**
 * The classic worker script that loads the module entry at `entryUrl`. Its own listener, registered first, stops every
 * message until the entry has loaded (so the entry never sees one twice), then the held messages are dispatched again
 * in order. If the entry fails to load it answers id 0 with the reason, which `startDecodeWorker` reports.
 */
export function decodeBootstrap(entryUrl: string): string {
  return `"use strict";
const held = [];
const hold = (e) => { held.push(e.data); e.stopImmediatePropagation(); };
self.addEventListener('message', hold);
import(${JSON.stringify(entryUrl)}).then(() => {
  self.removeEventListener('message', hold);
  for (const data of held) self.dispatchEvent(new MessageEvent('message', { data }));
}, (e) => {
  self.removeEventListener('message', hold);
  self.postMessage({ id: 0, ok: false, error: 'the worker entry did not load: ' + (e && e.message ? e.message : String(e)) });
});
`;
}

/**
 * Starts the decode worker and waits for its first answer. Resolves with the service, or with the reason it did not
 * start (a string): the caller fails the page naming the decode worker and does not fall back (a worker that does
 * not start is never `unsupported`, which is only for an API the browser lacks).
 */
export async function startDecodeWorker(timeoutMs = WORKER_START_MS): Promise<DecodeWorker | string> {
  if (typeof Worker === 'undefined') return 'Worker is absent in the frame';
  let binaries: CodecBinaries;
  try {
    binaries = await codecBinaries();
  } catch (e) {
    return `the codec files could not be fetched: ${message(e)}`;
  }
  const url = URL.createObjectURL(new Blob([decodeBootstrap(serverUrl('/worker/decode.ts'))], { type: 'text/javascript' }));
  let worker: Worker;
  try {
    worker = new Worker(url);
  } catch (e) {
    URL.revokeObjectURL(url);
    return `new Worker threw: ${message(e)}`;
  }
  const started = await new Promise<string | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(`no answer within ${timeoutMs} ms`), timeoutMs);
    const finish = (why: string | undefined): void => {
      clearTimeout(timer);
      resolve(why);
    };
    worker.addEventListener('error', (e: ErrorEvent) => {
      e.preventDefault();
      finish(`the worker failed to load: ${e.message || 'no message'}`);
    });
    worker.addEventListener('message', (e: MessageEvent) => {
      const r = e.data as { id?: unknown; ok?: unknown; error?: unknown } | null;
      if (r?.id !== 0) return;
      // The codec is awaited before any request is answered: only its failure, or the entry's, differs from the unknown op.
      const error = typeof r.error === 'string' ? r.error : '';
      finish(/unknown decode op/.test(error) ? undefined : `the worker answered: ${error || 'no message'}`);
    });
    initDecodeWorker(worker, binaries);
    worker.postMessage({ id: 0, op: 'ping' });
  });
  URL.revokeObjectURL(url);
  if (started !== undefined) {
    worker.terminate();
    return started;
  }
  const service = connectDecodeWorker(worker);
  return {
    service,
    worker,
    close() {
      service.close();
      worker.terminate();
    },
  };
}

/** The decode service in the frame's own thread. */
export async function inProcessDecode(): Promise<DecodeService> {
  return createDecodeService(await createTextureCodec(await codecBinaries()));
}

export interface Fixture { descriptor: TextureResource; blob: Uint8Array }
const FIXTURES: readonly FixtureTexture[] = ['base', 'normal', 'orm', 'emissive', 'light', 'quad16'];
let fixtureJson: Promise<Record<string, { descriptor: TextureResource }>> | undefined;

/** One texture fixture's descriptor (from `fixtures.json`) and KTX2 bytes. */
export async function fixture(name: FixtureTexture): Promise<Fixture> {
  fixtureJson ??= fetchOk('/fixtures/textures/fixtures.json').then((r) => r.json() as Promise<Record<string, { descriptor: TextureResource }>>);
  const [all, blob] = await Promise.all([fixtureJson, fetchOk(`/fixtures/textures/${name}.ktx2`).then((r) => r.arrayBuffer())]);
  const entry = all[name];
  if (entry === undefined) throw new Error(`fixtures.json has no ${name}`);
  return { descriptor: entry.descriptor, blob: new Uint8Array(blob) };
}

/** Every level of each fixture decoded to `target` by `decode`: the conformance scene's real texels. */
export async function fixtureTextures(decode: DecodeService, target: TextureTarget): Promise<ConformanceTextures> {
  const levels = new Map<FixtureTexture, Uint8Array[]>();
  for (const name of FIXTURES) {
    const f = await fixture(name);
    levels.set(name, (await decode.texture(f.blob, true, f.descriptor, 0, target)).levels);
  }
  return { target, realTexels: true, levelsOf: (name) => levels.get(name)!.map((l) => l.slice()) };
}
