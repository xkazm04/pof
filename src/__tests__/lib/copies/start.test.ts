/** The start hook: one copy shortly after the start, none for unchanged data, one a day after. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UI_TIMEOUTS } from '@/lib/constants';
import { listCopies } from '@/lib/copies/folder';
import { startSafeCopies } from '@/lib/copies/start';
import { makeDb, write } from './fixture';

afterEach(() => vi.useRealTimers());

describe('startSafeCopies', () => {
  it('copies after the start and then once a day when the data changed', async () => {
    const db = makeDb(5);
    process.env.POF_DB_PATH = db;
    vi.useFakeTimers();
    startSafeCopies();
    startSafeCopies();
    expect(listCopies(db)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(UI_TIMEOUTS.copyStartDelay);
    await vi.waitFor(() => expect(listCopies(db)).toHaveLength(1));
    write(db, 'new');
    await vi.advanceTimersByTimeAsync(UI_TIMEOUTS.copyCheckInterval);
    expect(listCopies(db)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(UI_TIMEOUTS.copyMaxAge);
    await vi.waitFor(() => expect(listCopies(db)).toHaveLength(2));
  });
});
