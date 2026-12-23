import { createHash } from 'node:crypto';
import { parseSave } from '@pof-std/contracts';
import { describe, expect, it } from 'vitest';
import { canonicalJson, createFileStore, createSaveStore, memoryKv, payloadHash, sha256Hex, type KvSeam } from '../src/index.ts';
import { save } from './fixtures.ts';

describe('sha256 + canonical JSON', () => {
  it('matches node:crypto on ASCII, unicode, empty and multi-block input', () => {
    for (const text of ['', 'abc', 'Castra Clausa — žluťoučký kůň 🐎', 'x'.repeat(1000)]) {
      expect(sha256Hex(text)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'));
    }
  });

  it('sorts keys at every depth, keeps array order, drops undefined members', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: undefined } })).toBe('{"a":{"d":[3,{"y":2,"z":1}]},"b":1}');
    expect(payloadHash({ a: 1, b: 2 })).toBe(payloadHash({ b: 2, a: 1 }));
  });

  it('makeSave builds a valid pof.save/1', () => {
    expect(parseSave(save()).ok).toBe(true);
  });
});

describe('createSaveStore', () => {
  it('round-trips a save, lists it, deletes it', async () => {
    const s = createSaveStore(memoryKv());
    expect(await s.put(save('manual-1'))).toMatchObject({ ok: true });
    expect(await s.get('sample-game', 'manual-1')).toEqual({ ok: true, value: save('manual-1') });
    expect(await s.list('sample-game')).toEqual({ ok: true, value: [{ slot: 'manual-1', v: 1, at: '2026-12-18T10:00:00.000Z', playMs: 1234 }] });
    expect(await s.delete('sample-game', 'manual-1')).toEqual({ ok: true, value: 'manual-1' });
    expect(await s.get('sample-game', 'manual-1')).toMatchObject({ ok: false, reason: 'not-found' });
  });

  it('refuses a save whose v is newer than the store max (newer-version)', async () => {
    const s = createSaveStore(memoryKv(), { maxV: 2 });
    expect(await s.put(save('manual-1', 3))).toMatchObject({ ok: false, reason: 'newer-version' });
    expect(await s.put(save('manual-1', 2))).toMatchObject({ ok: true });
  });

  it('never overwrites a newer save with an older one, and never reads past its ceiling', async () => {
    const kv = memoryKv();
    await createSaveStore(kv).put(save('auto-1', 5));
    const old = createSaveStore(kv, { maxV: 4 });
    expect(await old.put(save('auto-1', 4))).toMatchObject({ ok: false, reason: 'newer-version' });
    expect(await old.get('sample-game', 'auto-1')).toMatchObject({ ok: false, reason: 'newer-version' });
  });

  it('never overwrites a save written in a newer envelope format, and says why it cannot read it', async () => {
    const kv = memoryKv();
    const newer = { ...save('auto-1'), format: 'pof.save/2', chapters: [1, 2] };
    await kv.put('sample-game/auto-1', newer);
    const s = createSaveStore(kv);
    expect(await s.put(save('auto-1'))).toMatchObject({ ok: false, reason: 'newer-version' });
    expect(await kv.get('sample-game/auto-1')).toEqual(newer);
    expect(await s.get('sample-game', 'auto-1')).toMatchObject({ ok: false, reason: 'newer-version' });
  });

  it('writes over a damaged save, so a broken slot does not stay broken', async () => {
    const kv = memoryKv();
    await kv.put('sample-game/auto-1', { format: 'pof.save/1', half: true });
    const s = createSaveStore(kv);
    expect(await s.get('sample-game', 'auto-1')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await s.put(save('auto-1'))).toMatchObject({ ok: true });
  });

  it('refuses a save whose hash does not match its payload', async () => {
    const s = createSaveStore(memoryKv());
    expect(await s.put({ ...save(), payload: { gold: 9999 } })).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('namespaces by game id', async () => {
    const s = createSaveStore(memoryKv());
    await s.put(save('manual-1', 1, { a: 1 }, 'other-game'));
    expect(await s.list('sample-game')).toEqual({ ok: true, value: [] });
    expect(await s.get('sample-game', 'manual-1')).toMatchObject({ ok: false, reason: 'not-found' });
  });

  it('never throws: a failing backend is unavailable, a full one is quota', async () => {
    const broken: KvSeam = {
      get: () => Promise.reject(new Error('boom')),
      put: () => Promise.reject(Object.assign(new Error('full'), { name: 'QuotaExceededError' })),
      delete: () => Promise.reject(new Error('boom')),
      keys: () => Promise.reject(new Error('boom')),
      probe: () => Promise.reject(new Error('denied')),
    };
    const s = createSaveStore(broken);
    expect(await s.available()).toBe(false);
    expect(await s.get('sample-game', 'manual-1')).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(await s.list('sample-game')).toMatchObject({ ok: false, reason: 'unavailable' });
    const put = createSaveStore({ ...memoryKv(), put: broken.put });
    expect(await put.put(save())).toMatchObject({ ok: false, reason: 'quota' });
  });
});

describe('createFileStore', () => {
  const fake = (picked: string | undefined) => {
    const downloads: { name: string; text: string }[] = [];
    const store = createFileStore({
      maxV: 3,
      seams: { download: (name, text) => downloads.push({ name, text }), pick: async () => picked },
    });
    return { store, downloads };
  };

  it('exports the SaveDoc as a .poofsave.json that imports back', async () => {
    const { store, downloads } = fake(undefined);
    const r = await store.export(save());
    expect(r).toMatchObject({ ok: true });
    expect(downloads[0]?.name).toMatch(/^sample-game-manual-1-.*\.poofsave\.json$/);
    const back = fake(downloads[0]?.text);
    expect(await back.store.import('sample-game')).toEqual({ ok: true, value: save() });
  });

  it('refuses garbage, another game, a newer v and a cancelled pick', async () => {
    expect(await fake('not json').store.import('sample-game')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await fake('{"format":"x"}').store.import('sample-game')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await fake(JSON.stringify(save('manual-1', 1, {}, 'other-game'))).store.import('sample-game')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await fake(JSON.stringify(save('manual-1', 4))).store.import('sample-game')).toMatchObject({ ok: false, reason: 'newer-version' });
    expect(await fake(undefined).store.import('sample-game')).toMatchObject({ ok: false, reason: 'refused-by-player' });
  });
});
