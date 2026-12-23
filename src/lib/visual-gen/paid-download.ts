/**
 * Fetch the bytes of a result that is ALREADY PAID FOR (server-side).
 *
 * The provider finished and charged; only our copy is missing. One dropped connection must not
 * throw that away, and a 200 that carries nothing is not a result, so: three tries, and an empty
 * body (or one the caller's `refuse` rejects) counts as a failed try. Throws the last reason.
 */
const TRIES = 3;
const WAIT_MS = 2_000;

export interface PaidDownloadOptions {
  /** Starts the error message, e.g. `Leonardo image download`. */
  label: string;
  fetchFn?: typeof globalThis.fetch;
  /** Wait between tries. Lowered in tests. */
  waitMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Why these bytes are not the result, or null when they are. */
  refuse?: (bytes: Uint8Array) => string | null;
}

export async function downloadPaidBytes(url: string, opts: PaidDownloadOptions): Promise<Uint8Array> {
  const doFetch = opts.fetchFn ?? globalThis.fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let reason = '';
  let cause: unknown;
  for (let i = 0; i < TRIES; i++) {
    if (i > 0) await sleep(opts.waitMs ?? WAIT_MS);
    try {
      const res = await doFetch(url);
      if (!res.ok) { reason = `HTTP ${res.status}`; continue; }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const refused = bytes.length === 0 ? 'the file was empty' : opts.refuse?.(bytes) ?? null;
      if (!refused) return bytes;
      reason = refused;
    } catch (e) {
      cause = e;
      reason = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`${opts.label} failed: ${reason}`, { cause });
}
