import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HeightfieldResource, MeshResource } from '@pof-std/contracts';
import {
  TARGET_ORDER, connectDecodeWorker, createDecodeService, createTextureCodec, initDecodeWorker, serveDecodeRequests,
  type DecodeService, type WorkerLike,
} from '../src/index.ts';
import { suffixRange } from '@pof-std/engine-world';
import { basisBinaries, blobOf, copy, nodeRequire, shard, textureBlob, textures } from './helpers.ts';

/** A WorkerLike whose events the test fires by hand. */
function handWorker(): WorkerLike & { fire(type: 'message' | 'error' | 'messageerror', e: { data?: unknown; message?: unknown }): void; sent: unknown[] } {
  const listeners = new Map<string, ((e: { data?: unknown; message?: unknown }) => void)[]>();
  const sent: unknown[] = [];
  return {
    sent,
    postMessage: (m) => void sent.push(m),
    addEventListener: (type, l) => void listeners.set(type, [...(listeners.get(type) ?? []), l]),
    fire: (type, e) => listeners.get(type)?.forEach((l) => l(e)),
  };
}

/** A Node MessagePort as the structural worker the service speaks to. */
const asWorker = (p: MessagePort): WorkerLike => ({
  postMessage: (m, transfer) => p.postMessage(m, transfer as never),
  addEventListener: (type, listener) => {
    if (type === 'message') p.on('message', (data: unknown) => listener({ data }));
    else if (type === 'messageerror') p.on('messageerror', (e: unknown) => listener({ message: e instanceof Error ? e.message : String(e) }));
  },
});

const mesh = shard.resources.find((r): r is MeshResource => r.kind === 'mesh' && r.lods.length > 1) as MeshResource;
const field = shard.resources[5] as HeightfieldResource;
const quad = textures.quad16.descriptor;

const ports: MessagePort[] = [];
function channel(): [MessagePort, MessagePort] {
  const c = new MessageChannel();
  ports.push(c.port1, c.port2);
  return [c.port1, c.port2];
}

let local: DecodeService;
let remote: DecodeService;

beforeAll(async () => {
  const binaries = basisBinaries();
  local = createDecodeService(await createTextureCodec(binaries, { nodeRequire }));
  const [page, worker] = channel();
  // The worker side in this test runs in the same Node process, so its Basis glue needs Node's require: hand it in
  // through a scope object the way `self` would be in a browser worker.
  serveDecodeRequests(asWorker(worker), { nodeRequire });
  const w = asWorker(page);
  initDecodeWorker(w, binaries);
  remote = connectDecodeWorker(w);
});

afterAll(() => {
  remote.close();
  for (const p of ports) p.close();
});

describe('the decode worker', () => {
  it('answers what the in-process service answers', async () => {
    const blob = textureBlob('quad16');
    for (const target of TARGET_ORDER) {
      const a = await local.texture(copy(blob), true, quad, 0, target);
      const b = await remote.texture(copy(blob), true, quad, 0, target);
      expect([b.width, b.height]).toEqual([a.width, a.height]);
      expect(b.levels).toEqual(a.levels);
      expect(Object.keys(b.ms).sort()).toEqual(['inflate', 'transcode']);
      // The reply carries the decode's own duration, measured on the worker side: work, with no queue or round trip in it.
      expect(b.workMs).toBeGreaterThanOrEqual(b.ms.inflate + b.ms.transcode);
    }
    for (const [a, b] of [
      [await local.mesh(blobOf(mesh), mesh), await remote.mesh(blobOf(mesh), mesh)],
      [await local.terrain(blobOf(field), field, { stride: 4, skirtMetres: 4 }), await remote.terrain(blobOf(field), field, { stride: 4, skirtMetres: 4 })],
    ]) {
      expect(b.command).toEqual(a.command);
      expect(b.radius).toBe(a.radius);
      expect(b.ms).toBeGreaterThanOrEqual(0);
      b.command.lods.forEach((l, k) => expect(l.indices.constructor).toBe(a.command.lods[k].indices.constructor));
    }
  });

  it('transfers an input that covers its whole buffer', async () => {
    const blob = blobOf(mesh);
    const pending = remote.mesh(blob, mesh);
    expect(blob.byteLength).toBe(0);
    await pending;
  });

  it('copies an input that covers part of its buffer, so the rest is never detached', async () => {
    const blob = textureBlob('quad16');
    const before = blob.slice();
    const s = suffixRange(quad, 1);
    if (!s) throw new Error('no suffix');
    const view = blob.subarray(s.offset, s.offset + s.bytes);
    expect(view.byteOffset).toBeGreaterThan(0);
    const b = await remote.texture(view, false, quad, 1, 'bc7');
    expect(blob).toEqual(before);
    expect(view.byteLength).toBe(s.bytes);
    const a = await local.texture(blob.slice(s.offset, s.offset + s.bytes), false, quad, 1, 'bc7');
    expect(b.levels).toEqual(a.levels);
    expect([b.width, b.height]).toEqual([8, 8]);
  });

  it('rejects a failing request with its message, and the next request still works', async () => {
    let local5 = '';
    await local.texture(textureBlob('quad16'), true, quad, 5, 'bc7').catch((e: Error) => (local5 = e.message));
    expect(local5).toMatch(/level 5/);
    await expect(remote.texture(textureBlob('quad16'), true, quad, 5, 'bc7')).rejects.toThrow(local5);
    const t = await remote.texture(textureBlob('quad16'), true, quad, 0, 'bc7');
    expect(t.levels.length).toBe(5);
  });

  it('resolves each promise with its own answer when answers come out of order', async () => {
    const [page, fakeWorker] = channel();
    const held: { id: number; data: unknown }[] = [];
    fakeWorker.on('message', (data: { id: number }) => {
      held.push({ id: data.id, data });
      if (held.length < 3) return;
      // Answer in reverse order, each with a result that names its own request.
      for (const h of [...held].reverse()) {
        const req = h.data as { op: string };
        if (req.op === 'texture') fakeWorker.postMessage({ id: h.id, ok: true, result: { levels: [], width: h.id, height: h.id, ms: { inflate: 0, transcode: 0 } } });
        else fakeWorker.postMessage({ id: h.id, ok: false, error: `request ${h.id} failed` });
      }
    });
    const s = connectDecodeWorker(asWorker(page));
    const a = s.texture(copy(textureBlob('quad16')), true, quad, 0, 'bc7');
    const b = s.mesh(blobOf(mesh), mesh);
    const c = s.texture(copy(textureBlob('quad16')), true, quad, 0, 'rgba8');
    const [ra, rb, rc] = await Promise.allSettled([a, b, c]);
    const ids = held.map((h) => h.id); // in the order the requests were sent: a, b, c
    expect(new Set(ids).size).toBe(3);
    expect(ra.status === 'fulfilled' && ra.value.width).toBe(ids[0]);
    expect(rc.status === 'fulfilled' && rc.value.width).toBe(ids[2]);
    expect(rb.status === 'rejected' && (rb.reason as Error).message).toBe(`request ${ids[1]} failed`);
    s.close();
  });

  it('an error or messageerror event rejects what is pending and every later call with the event', async () => {
    for (const type of ['error', 'messageerror'] as const) {
      const w = handWorker();
      const s = connectDecodeWorker(w);
      const p = s.mesh(blobOf(mesh), mesh);
      const q = s.texture(copy(textureBlob('quad16')), true, quad, 0, 'bc7');
      w.fire(type, { message: 'boom' });
      const want = `the decode worker failed (${type}: boom)`;
      await expect(p).rejects.toThrow(want);
      await expect(q).rejects.toThrow(want);
      await expect(s.terrain(blobOf(field), field, { stride: 4, skirtMetres: 4 })).rejects.toThrow(want);
      expect(w.sent.length).toBe(2); // the later call never reached the dead worker
      // A late reply to a failed request is ignored.
      w.fire('message', { data: { id: 1, ok: true, result: {} } });
    }
  });

  it('the worker side answers a reply that cannot be posted as a failure, and never throws out of its handler', async () => {
    const posts: unknown[] = [];
    const w = handWorker();
    w.postMessage = (m) => {
      if ((m as { ok?: boolean }).ok === true) throw new Error('DataCloneError: refused');
      posts.push(m);
    };
    serveDecodeRequests(w, { nodeRequire });
    w.fire('message', { data: { kind: 'init', ...basisBinaries() } });
    w.fire('message', { data: { id: 7, op: 'terrain', blob: blobOf(field), d: field, o: { stride: 4, skirtMetres: 4 } } });
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toEqual({ id: 7, ok: false, error: 'the decode worker could not post its answer: DataCloneError: refused' });

    // A scope that refuses every message: the request before init cannot even be answered, and nothing escapes.
    const dead = handWorker();
    dead.postMessage = () => {
      throw new Error('closed');
    };
    serveDecodeRequests(dead);
    dead.fire('message', { data: { id: 1, op: 'mesh', blob: new Uint8Array(4), d: mesh } });
    await new Promise((r) => setTimeout(r, 10));
  });

  it('close() rejects what is still pending, and later calls', async () => {
    const [page] = channel(); // nobody answers
    const s = connectDecodeWorker(asWorker(page));
    const p = s.mesh(blobOf(mesh), mesh);
    s.close();
    await expect(p).rejects.toThrow(/closed/);
    await expect(s.terrain(blobOf(field), field, { stride: 4, skirtMetres: 4 })).rejects.toThrow(/closed/);
  });
});
