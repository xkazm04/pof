/**
 * The guards in front of the CLIs: a sliding-window call cap and a concurrency semaphore.
 * In-memory and per process: the bridge is one process on one machine.
 */

export type Take = { ok: true } | { ok: false; retryAfterMs: number };

/** At most `limit` takes per key in any `windowMs`. */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(limit: number, windowMs = 60_000, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  private live(key: string): number[] {
    const t = this.now();
    const list = (this.hits.get(key) ?? []).filter((h) => h > t - this.windowMs);
    if (list.length === 0) this.hits.delete(key);
    else this.hits.set(key, list);
    return list;
  }

  /** Would every key admit one more? Records a hit on all of them only if so. */
  takeAll(keys: readonly string[]): Take {
    let wait = 0;
    for (const k of keys) {
      const list = this.live(k);
      // A limit of 0 has no first hit to wait out: it refuses every call.
      if (list.length >= this.limit) wait = Math.max(wait, (list[0] ?? this.now()) + this.windowMs - this.now());
    }
    if (wait > 0) return { ok: false, retryAfterMs: wait };
    const t = this.now();
    for (const k of keys) this.hits.set(k, [...this.live(k), t]);
    return { ok: true };
  }
}

/** A counting semaphore whose waiters leave the queue when their signal aborts. */
export class Semaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];
  private readonly max: number;

  constructor(max: number) {
    this.max = max;
  }

  get inUse(): number {
    return this.active;
  }

  acquire(signal: AbortSignal): Promise<(() => void) | undefined> {
    if (signal.aborted) return Promise.resolve(undefined);
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      this.active -= 1;
      this.queue.shift()?.();
    };
    if (this.active < this.max) {
      this.active += 1;
      return Promise.resolve(release);
    }
    return new Promise((resolve) => {
      const grant = (): void => {
        signal.removeEventListener('abort', onAbort);
        this.active += 1;
        resolve(release);
      };
      const onAbort = (): void => {
        const i = this.queue.indexOf(grant);
        if (i >= 0) this.queue.splice(i, 1);
        resolve(undefined);
      };
      this.queue.push(grant);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }
}
