const TRANSIENT = new Set(['EPERM', 'EACCES', 'EBUSY']);

/**
 * Runs a file operation, retrying a bounded number of times when Windows reports a transient lock
 * (antivirus or the indexer holding a fresh file). After the last try the error is thrown with `label` in its message.
 */
export async function retryTransient<T>(label: string, op: () => Promise<T>, tries = 5, delayMs = 20): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await op();
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === undefined || !TRANSIENT.has(code)) throw err;
      if (attempt >= tries) throw new Error(`${label}: still locked after ${tries} tries (${code})`, { cause: err });
      await new Promise((r) => setTimeout(r, delayMs * attempt));
    }
  }
}
