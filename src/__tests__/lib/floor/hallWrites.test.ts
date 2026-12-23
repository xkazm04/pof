/** A Hall write always ends: a reply that never comes is not waited for for ever, and says what is and is not known. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sendHallWrite, UNANSWERED, type HallWrite } from '@/lib/floor/hallWrites';
import { UI_TIMEOUTS } from '@/lib/constants';

const write: HallWrite = { door: 'status/actions', body: { kind: 'answer', problemId: 'p-1', choice: 'A' }, says: '' };
/** A server that takes the request and never replies; the caller's own signal is the only way out. */
const never = (init?: RequestInit) => new Promise<Response>((_, no) => { init?.signal?.addEventListener('abort', () => no(new DOMException('The operation was aborted.', 'AbortError'))); });
const token = () => new Response(JSON.stringify({ success: true, data: { token: 't' } }), { status: 200 });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

async function outcome(): Promise<unknown> {
  let end: unknown = 'still waiting';
  void sendHallWrite('rtai', write).then((r) => { end = r; });
  await vi.advanceTimersByTimeAsync(UI_TIMEOUTS.floorWriteReply + 1);
  return end;
}

it('a write nobody replies to ends as "may have been recorded", so the next answer can be sent', async () => {
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => (url.endsWith('/gate') ? Promise.resolve(token()) : never(init))));
  expect(await outcome()).toEqual({ ok: false, error: UNANSWERED });
});

it('a page token nobody hands out ends as "nothing was sent"', async () => {
  const f = vi.fn((_: string, init?: RequestInit) => never(init));
  vi.stubGlobal('fetch', f);
  expect(await outcome()).toMatchObject({ ok: false, error: expect.stringMatching(/did not reply within \d+ seconds\. Nothing was sent/) });
  expect(f).toHaveBeenCalledTimes(1);
});

it('a lost connection says so in words the owner knows', async () => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
  expect(await outcome()).toEqual({ ok: false, error: 'Poof could not be reached. Nothing was sent; your answer is still here.' });
});
