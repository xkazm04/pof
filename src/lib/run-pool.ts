/**
 * Run `fn` over `items` with at most `limit` in flight. Results keep INPUT order regardless of
 * completion order.
 *
 * A rejection propagates (the caller's `fn` is expected to capture its own per-item errors);
 * `limit` is clamped to >= 1 so a bad flag degrades to serial, never to zero workers.
 */
export async function runPool<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const width = Math.max(1, Math.min(Math.floor(limit) || 1, items.length || 1));
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: width }, worker));
  return out;
}
