// @vitest-environment node
import fs from 'node:fs'; import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { readJsonFile } from '@/lib/floor/door';
import { createFloorMemo } from '@/lib/floor/read/memo';
import { found, serveFloor } from '@/lib/floor/read/serve';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const dir = makeTempDir('floor-memo-');
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const Model = z.object({ asOf: z.string(), doc: z.unknown() });

function route() {
  const memo = createFloorMemo(); const file = path.join(dir, `${Math.random()}.json`);
  const build = vi.fn((game: { now: Date }) => { const r = readJsonFile(file); return found({ asOf: game.now.toISOString(), doc: r.ok ? r.data : 'absent' }); });
  const get = async (gameId = 'pof', tag?: string, now = new Date()) => {
    const res = await serveFloor(gameId, 'test', Model, build, { memo, game: { now }, req: { headers: { get: () => tag ?? null } } });
    return { res, body: res.status === 200 ? (await res.json()).data as { asOf: string; doc: unknown } : null };
  };
  return { file, build, get };
}

describe('the read routes reuse an answer only while nothing it read has changed', () => {
  it('reuses it, stamps the read instant afresh, and answers 304 to the same tag', async () => {
    const r = route(); fs.writeFileSync(r.file, '{"a":1}');
    const one = await r.get('pof', undefined, new Date('2026-01-01T00:00:00.001Z'));
    const two = await r.get('pof', undefined, new Date('2026-01-02T00:00:00.002Z'));
    expect(r.build).toHaveBeenCalledTimes(1);
    expect(two.body).toEqual({ asOf: '2026-01-02T00:00:00.002Z', doc: { a: 1 } });
    expect(two.res.headers.get('etag')).toBe(one.res.headers.get('etag'));
    expect((await r.get('pof', one.res.headers.get('etag') ?? '')).res.status).toBe(304);
  });

  it('rebuilds when a file it read changes, and when one it looked for appears', async () => {
    const r = route();
    expect((await r.get()).body?.doc).toBe('absent');
    fs.writeFileSync(r.file, '{"a":1}'); expect((await r.get()).body?.doc).toEqual({ a: 1 });
    fs.writeFileSync(r.file, '{"a":22}'); expect((await r.get()).body?.doc).toEqual({ a: 22 });
    expect(r.build).toHaveBeenCalledTimes(3);
  });

  it('rebuilds after a write to what it read, not after another one, and keeps games apart', async () => {
    const r = route(), put = (key: string) => getStatusDb().prepare('INSERT OR REPLACE INTO test_scratch (key, value) VALUES (?, ?)').run(key, String(Math.random()));
    getStatusDb().exec('CREATE TABLE IF NOT EXISTS test_scratch (key TEXT PRIMARY KEY, value TEXT)');
    const plain = r.build.getMockImplementation()!;
    await r.get(); put('perf-memo-test'); await r.get(); expect(r.build).toHaveBeenCalledTimes(1);
    r.build.mockReset(); r.build.mockImplementation((game) => { getStatusDb().prepare('SELECT value FROM test_scratch').all(); return plain(game); });
    fs.writeFileSync(r.file, '{"a":3}'); await r.get(); await r.get(); expect(r.build).toHaveBeenCalledTimes(1);
    put('perf-memo-test');
    await r.get(); expect(r.build).toHaveBeenCalledTimes(2);
    await r.get('gtai'); await r.get('pof'); expect(r.build).toHaveBeenCalledTimes(3);
  });
});
