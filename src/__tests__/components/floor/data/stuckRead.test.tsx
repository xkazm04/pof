/** A server that takes a read and never answers: the read ends, the skeleton says so early, and asking again is new. */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiSource, retryReads } from '@/components/floor/data/floorSource';
import { LayerSkeleton, plainReason } from '@/components/floor/shell/Boot';
import { SlowRead } from '@/components/floor/shell/SlowRead';
import { UI_TIMEOUTS } from '@/lib/constants';

interface Sent { url: string; signal: AbortSignal; answer: (data: unknown) => void; headersOnly: () => void }
const sent: Sent[] = [];
const reply = (data: unknown) => ({ status: 200, headers: { get: () => null }, json: async () => ({ success: true, data }) });
const aborted = (signal: AbortSignal, no: (e: Error) => void) => signal.addEventListener('abort', () => no(new Error('This operation was aborted')));

beforeEach(() => {
  vi.useFakeTimers();
  sent.length = 0;
  vi.stubGlobal('fetch', vi.fn((url: string, init: { signal: AbortSignal }) => new Promise((go, no) => {
    aborted(init.signal, no);
    sent.push({
      url, signal: init.signal, answer: (data) => go(reply(data)),
      headersOnly: () => go({ status: 200, headers: { get: () => null }, json: () => new Promise((_, cut) => aborted(init.signal, cut)) }),
    });
  })));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('a stuck read', () => {
  it('ends in a sentence after the limit, not before, and the next read is a new request', async () => {
    let got: unknown;
    void apiSource.l0('stuck').then((r) => { got = r; });
    await pass(UI_TIMEOUTS.floorReadReply - 1);
    expect(got).toBeUndefined();
    await pass(1);
    expect(got).toEqual({ ok: false, error: 'the Poof server did not answer within 60 seconds' });
    expect(plainReason((got as { error: string }).error)).toContain('took too long');
    void apiSource.l0('stuck');
    expect(sent).toHaveLength(2);
  });

  it('ends also when the headers came and the body never does', async () => {
    let got: unknown;
    void apiSource.l0('body').then((r) => { got = r; });
    sent[0].headersOnly();
    await pass(UI_TIMEOUTS.floorReadReply);
    expect(got).toMatchObject({ ok: false, error: expect.stringContaining('did not answer within') });
  });

  it('is given up on Try again: who waited gets the new answer, and the old one never lands', async () => {
    const got: unknown[] = [];
    void apiSource.l0('again').then((r) => got.push(r));
    retryReads();
    // Reads left over from the tests above are asked again too; these two are this one's.
    const [first, second, ...more] = sent.filter((s) => s.url.includes('/again/'));
    expect(more).toEqual([]);
    expect(first.signal.aborted).toBe(true);
    second.answer('new');
    first.answer('old');
    await pass(0);
    expect(got).toEqual([{ ok: true, data: 'new' }]);
    expect(apiSource.peek?.l0('again')).toBe('new');
  });

  it('is said in the skeleton well before the limit, with a way to ask again', async () => {
    void apiSource.l0('skeleton');
    const { container } = render(<LayerSkeleton layer="plan" word="Opening the game" />);
    await pass(UI_TIMEOUTS.floorReadSlow - 1);
    expect(container.querySelector('button')).toBeNull();
    await pass(1);
    expect(container.textContent).toContain('taking longer than usual');
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    expect(sent.filter((s) => s.url.includes('skeleton'))).toHaveLength(2);
    expect(container.querySelector('button')).toBeNull();
    expect(container.textContent).toContain('Opening the game');
  });

  it('is said the same way where a room, a record, the Hall or the lore board waits', async () => {
    void apiSource.hall('waiting');
    const { container } = render(<SlowRead what="waiting" />);
    await pass(UI_TIMEOUTS.floorReadSlow);
    expect(container.textContent).toContain('taking longer than usual');
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    expect(sent.filter((s) => s.url.includes('waiting'))).toHaveLength(2);
    expect(container.textContent).toBe('');
  });
});
