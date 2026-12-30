import { expect, it } from 'vitest';

it('keeps the newer payload when two game versions save to the same slot concurrently', async () => {
  const { createSaveStore, makeSave, memoryKv } = await import('@pof-std/engine-host');
  const store = createSaveStore(memoryKv());
  const slot = {
    gameId: 'sample-game',
    slot: 'manual-1',
    at: '2026-12-29T12:00:00.000Z',
    playMs: 120_000,
  };
  const newer = makeSave({
    ...slot, v: 2, gameRev: 'release-2', payload: { chapter: 4, completedQuests: ['crossing'] },
  });
  const older = makeSave({
    ...slot, v: 1, gameRev: 'release-1', payload: { chapter: 2 },
  });

  const [newerWrite, olderWrite] = await Promise.all([store.put(newer), store.put(older)]);

  expect(newerWrite.ok).toBe(true);
  expect(olderWrite).toMatchObject({ ok: false, reason: 'newer-version' });
  expect(await store.get(slot.gameId, slot.slot)).toMatchObject({
    ok: true,
    value: { v: newer.v, payload: newer.payload },
  });
});
