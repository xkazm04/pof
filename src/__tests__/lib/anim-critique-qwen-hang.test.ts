/** One model that never answers, or answers with a broken body, must not stop the chain behind it. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeQwenVisionAttributed } from '@/lib/anim-critique/qwen';

const imgs = [{ base64: 'AAAA', mime: 'image/png' }];
const good = { ok: true, json: async () => ({ choices: [{ message: { content: 'fine' } }] }) };
afterEach(() => vi.unstubAllGlobals());

describe('the vision chain survives one bad model', () => {
  it('every request has a time limit, and a model that runs out of it is passed over', async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      signals.push(init.signal);
      if (signals.length === 1) throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      return good;
    }));
    const a = await makeQwenVisionAttributed({ apiKey: 'k', model: 'one', fallbackModels: ['two'] })(imgs, 'p');
    expect(a).toMatchObject({ text: 'fine', model: 'two', fellBackFrom: ['one'] });
    expect(signals).toHaveLength(2);
    for (const s of signals) expect(s).toBeInstanceOf(AbortSignal);
    expect(signals[0], 'each model gets its own limit').not.toBe(signals[1]);
  });

  it('a 200 whose body is not JSON falls through to the next model', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } })
      .mockResolvedValueOnce(good));
    const a = await makeQwenVisionAttributed({ apiKey: 'k', model: 'one', fallbackModels: ['two'] })(imgs, 'p');
    expect(a).toMatchObject({ text: 'fine', model: 'two', fellBackFrom: ['one'] });
  });
});
