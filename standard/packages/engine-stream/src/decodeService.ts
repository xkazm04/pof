/**
 * The decode path: cooked blobs to GPU-ready resource commands. A texture is decoded one stored level at a time
 * (inflate, then transcode to the run's target), a PMS1 mesh into a `pms1` mesh command with every LOD, a PHF1
 * heightfield into a `terrain` mesh command. `createDecodeService` runs in the calling thread; `connectDecodeWorker`
 * gives the same answers from a worker that runs `serveDecodeRequests`.
 */
import type { HeightfieldResource, MeshResource, TextureResource } from '@pof-std/contracts';
import type { MeshDecode, MeshLod, ResourceCommand, TextureTarget } from '@pof-std/engine-render3d';
import { buildTerrainMesh, canonicalVertices, decodePhf1, decodePms1, levelSize, limitsFor, suffixRange, uastcLevelBytes } from '@pof-std/engine-world';
import { createTextureCodec, type CodecBinaries, type TextureCodec } from './codec.ts';

export interface DecodedTexture {
  /** Levels base..last, finest first, each `levelBytes(target, width, height, k)` long. */
  levels: Uint8Array[];
  /** Size of level `base`. */
  width: number;
  height: number;
  /** Milliseconds spent in inflate and in transcode, summed over the levels. */
  ms: { inflate: number; transcode: number };
  /**
   * Milliseconds the whole call took where the decode ran (inside the worker when there is one), from its start to its
   * result: the decode's own work, with no queue and no round trip in it.
   */
  workMs: number;
}

export interface DecodedMeshes {
  command: Omit<Extract<ResourceCommand, { op: 'createMesh' }>, 'id'>;
  /** Radius of a sphere about the local origin that holds the mesh. */
  radius: number;
  /**
   * Milliseconds the whole call took where the decode ran (inside the worker when there is one), from its start to its
   * result, the LODs' and parts' assembly included: work, with no queue and no round trip, as a texture's `workMs` is.
   */
  ms: number;
}

export interface TerrainOptions { stride: number; skirtMetres: number; partCells?: number }

/**
 * Every call may detach its input bytes (`range` or `blob`): the worker implementation transfers them when the view
 * covers its whole ArrayBuffer. Callers must not read the input after the call, whichever implementation they hold.
 * Descriptors are not parsed here (a worker receives them unvalidated), so the service checks what it relies on.
 */
export interface DecodeService {
  /**
   * `range` holds the bytes of levels base..last (`suffixRange(d, base)`, `whole` false) or the whole blob (`whole`
   * true). Rejects, naming the texture's sha256 and a level, when the descriptor's sides are not integers in 4..8192
   * that are multiples of 4, when it lists more levels than the full mip chain, when its supercompression is not
   * `none` or `zstd`, when `base` is outside the levels, when the target is a block target and level `base` is not a
   * multiple of 4 on both sides, when `range` has the wrong length or a level lies outside it, when a level does not
   * inflate to its UASTC size, and when Basis cannot transcode a level. Never reads past `range`. The input may be
   * detached by the call.
   */
  texture(range: Uint8Array, whole: boolean, d: TextureResource, base: number, target: TextureTarget): Promise<DecodedTexture>;
  /** Every LOD of a PMS1 blob, one part per slot; rejects with the decoder's reason and detail. The input may be detached. */
  mesh(blob: Uint8Array, d: MeshResource): Promise<DecodedMeshes>;
  /** One LOD built by `buildTerrainMesh` from a PHF1 blob. The input may be detached. */
  terrain(blob: Uint8Array, d: HeightfieldResource, o: TerrainOptions): Promise<DecodedMeshes>;
  /** Rejects every pending and later call. */
  close(): void;
}

const BLOCK_TARGETS: ReadonlySet<TextureTarget> = new Set(['bc7', 'astc4x4', 'etc2']);
const identityDecode = (): MeshDecode => ({ positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [0, 0], uvScale: [1, 1] });
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const closedError = (): Error => new Error('the decode service is closed');

/** The local origin's distance to the farthest corner of an axis-aligned box. */
function boxRadius(min: readonly number[], max: readonly number[]): number {
  return Math.hypot(...[0, 1, 2].map((a) => Math.max(Math.abs(min[a]), Math.abs(max[a]))));
}

/** Levels in a full chain from `width` x `height` down to 1 x 1. */
const fullChain = (width: number, height: number): number => Math.floor(Math.log2(Math.max(width, height))) + 1;
const isTextureSide = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 4 && (n as number) <= 8192 && (n as number) % 4 === 0;

/** Decodes in the calling thread (Node tests, the reference run). */
export function createDecodeService(codec: TextureCodec): DecodeService {
  let closed = false;

  async function texture(range: Uint8Array, whole: boolean, d: TextureResource, base: number, target: TextureTarget): Promise<DecodedTexture> {
    if (closed) throw closedError();
    const started = performance.now();
    const fail = (level: number, why: string): never => {
      throw new Error(`texture ${d.sha256} level ${level}: ${why}`);
    };
    if (!isTextureSide(d.width) || !isTextureSide(d.height)) fail(0, `sides ${String(d.width)}x${String(d.height)} must be integers in 4..8192 that are multiples of 4`);
    if (!Array.isArray(d.levels) || d.levels.length === 0) fail(0, 'the descriptor lists no levels');
    const last = d.levels.length - 1;
    const chain = fullChain(d.width, d.height);
    if (d.levels.length > chain) fail(last, `${d.levels.length} levels is more than the full chain of ${chain} for ${d.width}x${d.height}`);
    if (d.supercompression !== 'none' && d.supercompression !== 'zstd') fail(0, `supercompression ${String(d.supercompression)} is not none or zstd`);
    if (!Number.isInteger(base) || base < 0 || base > last) fail(base, `the base is outside the ${d.levels.length} levels`);
    const size = levelSize(d.width, d.height, base);
    if (BLOCK_TARGETS.has(target) && (size.width % 4 !== 0 || size.height % 4 !== 0)) {
      fail(base, `${size.width}x${size.height} is not a multiple of 4 on both sides, which ${target} needs`);
    }
    let origin = 0;
    let expected = d.bytes;
    if (!whole) {
      const s = suffixRange(d, base);
      if (s === undefined) fail(base, `levels ${base}..${last} are not one contiguous range; decode the whole blob`);
      else {
        origin = s.offset;
        expected = s.bytes;
      }
    }
    if (range.length !== expected) fail(base, `the range is ${range.length} bytes, expected ${expected} (${whole ? 'the whole blob' : `levels ${base}..${last}`})`);
    const levels: Uint8Array[] = [];
    const ms = { inflate: 0, transcode: 0 };
    for (let k = base; k <= last; k++) {
      const lv = d.levels[k];
      const start = lv.offset - origin;
      const end = start + lv.bytes;
      if (!(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= end && end <= range.length)) fail(k, `bytes ${start}..${end} lie outside the ${range.length}-byte range`);
      const s = levelSize(d.width, d.height, k);
      try {
        const t0 = performance.now();
        const uastc = codec.inflate(range.subarray(start, end), d.supercompression, uastcLevelBytes(d.width, d.height, k));
        const t1 = performance.now();
        levels.push(codec.transcode(uastc, s.width, s.height, target));
        const t2 = performance.now();
        ms.inflate += t1 - t0;
        ms.transcode += t2 - t1;
      } catch (e) {
        fail(k, message(e));
      }
    }
    return { levels, width: size.width, height: size.height, ms, workMs: performance.now() - started };
  }

  async function mesh(blob: Uint8Array, d: MeshResource): Promise<DecodedMeshes> {
    if (closed) throw closedError();
    const t0 = performance.now();
    // limitsFor's maxBytes also bounds the decoded arrays, so it no longer holds the stored size to d.bytes: check it here.
    if (blob.length > d.bytes) throw new Error(`mesh ${d.sha256}: too-large: ${blob.length} bytes exceeds the descriptor's ${d.bytes}`);
    const r = await decodePms1(blob, limitsFor(d));
    if (!r.ok) throw new Error(`mesh ${d.sha256}: ${r.reason}: ${r.detail}`);
    const m = r.value;
    const vertices = canonicalVertices(m);
    // Every LOD at one index width: a blob that mixed widths would be widened to 32 bits.
    const wide = m.indices.some((i) => i instanceof Uint32Array);
    const lods: MeshLod[] = m.indices.map((indices, k) => ({
      indices: wide && indices instanceof Uint16Array ? Uint32Array.from(indices) : indices,
      parts: Uint32Array.from(m.header.lods[k].ranges.flatMap((x) => [x.first, x.count])),
    }));
    const h = m.header;
    // The whole call, the LODs and parts above included, as a texture's workMs covers its whole call.
    const ms = performance.now() - t0;
    return {
      command: {
        op: 'createMesh', layout: 'pms1', vertices, lods,
        decode: { positionOffset: [...h.positionOffset], positionScale: [...h.positionScale], uvOffset: [...h.uvOffset], uvScale: [...h.uvScale] },
      },
      radius: boxRadius(d.min, d.max),
      ms,
    };
  }

  async function terrain(blob: Uint8Array, d: HeightfieldResource, o: TerrainOptions): Promise<DecodedMeshes> {
    if (closed) throw closedError();
    const t0 = performance.now();
    const r = decodePhf1(blob, limitsFor(d));
    if (!r.ok) throw new Error(`heightfield ${d.sha256}: ${r.reason}: ${r.detail}`);
    const t = buildTerrainMesh(r.value, o);
    const ms = performance.now() - t0;
    return {
      command: {
        op: 'createMesh', layout: 'terrain',
        vertices: new Uint8Array(t.vertices.buffer, t.vertices.byteOffset, t.vertices.byteLength),
        decode: identityDecode(),
        lods: [{ indices: t.indices, parts: t.parts }],
      },
      radius: t.radius,
      ms,
    };
  }

  return {
    texture, mesh, terrain,
    close() {
      closed = true;
    },
  };
}

/** The part of a DOM `Worker` (page side) or worker scope (`self`) the protocol uses, so a Node test can stand in. */
export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  /**
   * `message` carries the data. A page-side worker also fires `error` (the worker died or its script failed to load)
   * and `messageerror` (a reply that would not deserialise); the client listens for both. The worker side listens for
   * `message` only.
   */
  addEventListener(type: 'message' | 'error' | 'messageerror', listener: (e: { data?: unknown; message?: unknown }) => void): void;
}

/** The worker's first message: the codec binaries. */
export interface DecodeWorkerInit { kind: 'init'; basisScript: string; basisWasm: Uint8Array }
export type DecodeRequest =
  | { id: number; op: 'texture'; range: Uint8Array; whole: boolean; d: TextureResource; base: number; target: TextureTarget }
  | { id: number; op: 'mesh'; blob: Uint8Array; d: MeshResource }
  | { id: number; op: 'terrain'; blob: Uint8Array; d: HeightfieldResource; o: TerrainOptions };
export type DecodeReply = { id: number; ok: true; result: DecodedTexture | DecodedMeshes } | { id: number; ok: false; error: string };

/** Each distinct ArrayBuffer under these views once (a list that names one twice is refused by postMessage). */
function buffersOf(views: readonly ArrayBufferView[]): Transferable[] {
  const out = new Set<ArrayBuffer>();
  for (const v of views) if (v.buffer instanceof ArrayBuffer && v.buffer.byteLength > 0) out.add(v.buffer);
  return [...out];
}

function resultBuffers(r: DecodedTexture | DecodedMeshes): Transferable[] {
  if ('levels' in r) return buffersOf(r.levels);
  return buffersOf([r.command.vertices, ...r.command.lods.flatMap((l) => [l.indices, l.parts])]);
}

/** Posts the init message a worker running `serveDecodeRequests` needs first. The binaries are copied, not transferred. */
export function initDecodeWorker(worker: WorkerLike, b: CodecBinaries): void {
  const init: DecodeWorkerInit = { kind: 'init', basisScript: b.basisScript, basisWasm: b.basisWasm };
  worker.postMessage(init);
}

/**
 * A DecodeService whose work runs in `worker` (which must run `serveDecodeRequests` and have had `initDecodeWorker`).
 * Same answers as `createDecodeService`. Input: a view that covers its whole ArrayBuffer is transferred, so the
 * caller's `range` or `blob` is detached (length 0) once the call returns; a view of part of a buffer (a subarray) is
 * copied first and the copy transferred, so bytes the caller did not pass are never detached. The answer's buffers are
 * transferred back. An `error` or `messageerror` event marks the service failed: every pending call rejects with an
 * Error naming the event, and every later call rejects at once with the same reason, so a runtime reports the worker
 * as dead instead of waiting on it. `close()` rejects what is pending and every later call; terminating the worker is
 * the caller's.
 */
export function connectDecodeWorker(worker: WorkerLike): DecodeService {
  let next = 1;
  let closed = false;
  let failure: string | undefined;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  const failAll = (why: string): void => {
    for (const p of pending.values()) p.reject(new Error(why));
    pending.clear();
  };
  const onFailure = (type: 'error' | 'messageerror') => (e: { message?: unknown }): void => {
    if (failure !== undefined) return;
    const detail = typeof e?.message === 'string' && e.message !== '' ? `: ${e.message}` : '';
    failure = `the decode worker failed (${type}${detail})`;
    failAll(failure);
  };
  worker.addEventListener('error', onFailure('error'));
  worker.addEventListener('messageerror', onFailure('messageerror'));
  worker.addEventListener('message', (e) => {
    const r = e.data as DecodeReply | undefined;
    if (r === null || typeof r !== 'object' || typeof r.id !== 'number') return;
    const p = pending.get(r.id);
    if (p === undefined) return;
    pending.delete(r.id);
    if (r.ok === true) p.resolve(r.result);
    else p.reject(new Error(typeof r.error === 'string' ? r.error : 'the decode worker failed without a message'));
  });
  /** The bytes to send: the view itself when it covers its whole buffer (transferred), else a copy of just its bytes. */
  const sendable = (input: Uint8Array): Uint8Array => (input.byteOffset === 0 && input.byteLength === input.buffer.byteLength ? input : input.slice());
  function call<T>(build: (bytes: Uint8Array) => DecodeRequest, input: Uint8Array): Promise<T> {
    if (closed) return Promise.reject(closedError());
    if (failure !== undefined) return Promise.reject(new Error(failure));
    const bytes = sendable(input);
    const request = build(bytes);
    return new Promise<T>((resolve, reject) => {
      pending.set(request.id, { resolve: resolve as (v: unknown) => void, reject });
      try {
        worker.postMessage(request, buffersOf([bytes]));
      } catch (e) {
        pending.delete(request.id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }
  return {
    texture: (range, whole, d, base, target) => call<DecodedTexture>((bytes) => ({ id: next++, op: 'texture', range: bytes, whole, d, base, target }), range),
    mesh: (blob, d) => call<DecodedMeshes>((bytes) => ({ id: next++, op: 'mesh', blob: bytes, d }), blob),
    terrain: (blob, d, o) => call<DecodedMeshes>((bytes) => ({ id: next++, op: 'terrain', blob: bytes, d, o }), blob),
    close() {
      closed = true;
      failAll('the decode service was closed with this request pending');
    },
  };
}

const isInit = (m: unknown): m is DecodeWorkerInit =>
  typeof m === 'object' && m !== null && (m as DecodeWorkerInit).kind === 'init' && typeof (m as DecodeWorkerInit).basisScript === 'string' && (m as DecodeWorkerInit).basisWasm instanceof Uint8Array;

/**
 * The worker side. The first message must be `{ kind: 'init', basisScript, basisWasm }`; every later message is a
 * `DecodeRequest`, answered with a `DecodeReply` carrying its id: the result with its buffers transferred, or
 * `{ ok: false, error }`. A codec that fails to load fails every request with its reason. `o.nodeRequire` is only for
 * a worker scope that runs in Node (a test); a browser worker leaves it out.
 */
export function serveDecodeRequests(scope: WorkerLike, o?: { nodeRequire?: unknown }): void {
  let service: Promise<DecodeService> | undefined;
  /** Posts a reply; never throws. A result that cannot be posted (it will not clone) is answered as a failure instead. */
  const reply = (r: DecodeReply, transfer: Transferable[] = []): void => {
    try {
      scope.postMessage(r, transfer);
    } catch (e) {
      if (!r.ok) return; // even a plain error reply could not be posted: nothing more can be sent
      try {
        scope.postMessage({ id: r.id, ok: false, error: `the decode worker could not post its answer: ${message(e)}` } satisfies DecodeReply);
      } catch {
        // the scope itself refuses messages; there is no channel left to report on
      }
    }
  };
  async function answer(m: DecodeRequest): Promise<void> {
    const id = m.id;
    try {
      if (service === undefined) throw new Error('the decode worker received a request before its init message');
      const s = await service;
      const result = m.op === 'texture' ? await s.texture(m.range, m.whole, m.d, m.base, m.target)
        : m.op === 'mesh' ? await s.mesh(m.blob, m.d)
          : m.op === 'terrain' ? await s.terrain(m.blob, m.d, m.o)
            : undefined;
      if (result === undefined) throw new Error(`unknown decode op ${String((m as { op: unknown }).op)}`);
      reply({ id, ok: true, result }, resultBuffers(result));
    } catch (e) {
      reply({ id, ok: false, error: message(e) });
    }
  }
  scope.addEventListener('message', (e) => {
    const m = e.data;
    if (isInit(m)) {
      if (service === undefined) {
        service = createTextureCodec({ basisScript: m.basisScript, basisWasm: m.basisWasm }, o).then(createDecodeService);
        service.catch(() => undefined); // reported to each request instead
      }
      return;
    }
    if (typeof m !== 'object' || m === null || !Number.isInteger((m as DecodeRequest).id)) return; // nothing to answer to
    void answer(m as DecodeRequest);
  });
}
