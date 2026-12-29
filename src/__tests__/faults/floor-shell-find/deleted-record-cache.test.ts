import { afterEach, expect, it, vi } from 'vitest';
import { apiSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorRoutes } from '@/lib/floor/routes';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('does not reopen a cached record after the server confirms the record is gone', async () => {
  const game = 'deleted-record-cache';
  const kind = 'character';
  const key = 'dent';
  const record = floorFixture('rtai').l2.pages.find((page) => page.key === key && page.item.kind === kind)?.item;
  expect(record).toBeDefined();

  // The owner opens the record, an agent deletes it, and a fresh check sees the deletion.
  vi.spyOn(Date, 'now').mockReturnValue(100_000);
  let deleted = false;
  vi.stubGlobal('fetch', async (url: string) => {
    if (url !== floorRoutes.l2(game, kind, key)) throw new Error(`Unexpected request to ${url}`);
    return deleted
      ? new Response(JSON.stringify({ success: false, error: 'Record not found' }), { status: 404 })
      : new Response(JSON.stringify({ success: true, data: record }), { headers: { ETag: '"record-v1"' } });
  });

  expect(await apiSource.l2(game, kind, key)).toMatchObject({ ok: true, data: record });
  deleted = true;
  expect(await apiSource.fresh?.l2(game, kind, key)).toMatchObject({ ok: false, gone: true });

  expect(await apiSource.l2(game, kind, key)).toMatchObject({ ok: false, gone: true });
});
