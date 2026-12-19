import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HeightfieldResource, MeshResource } from '@pof-std/contracts';
import {
  TARGET_ORDER, connectDecodeWorker, createDecodeService, createTextureCodec, initDecodeWorker, serveDecodeRequests,
  type DecodeService, type WorkerLike,
} from '../src/index.ts';
import { basisBinaries, blobOf, copy, nodeRequire, shard, textureBlob, textures } from './helpers.ts';

/** A Node MessagePort as the structural worker the service speaks to. */
const asWorker = (p: MessagePort): WorkerLike => ({
  postMessage: (m, transfer) => p.postMessage(m, transfer as never),
  addEventListener: (type, listener) => p.on(type, (data: unknown) => listener({ data })),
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
    }
    for (const [a, b] of [
      [await local.mesh(blobOf(mesh), mesh), await remote.mesh(blobOf(mesh), mesh)],
      [await local.terrain(blobOf(field), field, { stride: 4, skirtMetres: 4 }), await remote.terrain(blobOf(field), field, { stride: 4, skirtMetres: 4 })],
    ]) {
      expect(b.command).toEqual(a.command);
      expect(b.radius).toBe(a.radius);
      b.command.lods.forEach((l, k) => expect(l.indices.constructor).toBe(a.command.lods[k].indices.constructor));
    }
  });

  it('transfers the input buffer to the worker', async () => {
    const blob = blobOf(mesh);
    const pending = remote.mesh(blob, mesh);
    expect(blob.byteLength).toBe(0);
    await pending;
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

  it('close() rejects what is still pending, and later calls', async () => {
    const [page] = channel(); // nobody answers
    const s = connectDecodeWorker(asWorker(page));
    const p = s.mesh(blobOf(mesh), mesh);
    s.close();
    await expect(p).rejects.toThrow(/closed/);
    await expect(s.terrain(blobOf(field), field, { stride: 4, skirtMetres: 4 })).rejects.toThrow(/closed/);
  });
});
