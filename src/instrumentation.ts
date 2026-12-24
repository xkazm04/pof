/**
 * What the server does once when it starts. Every request is stamped with where its connection comes from
 * (`@/lib/devices/peer`), before anything can fail. Then a thought (`docs/architecture/dispatch.md`) left `running` or `applying`
 * by the previous process has no live turn any more, so it becomes `interrupted` and can be resumed, and the database gets
 * its safe copies (`@/lib/copies/start`), also when that scan failed. Node runtime only (the database is), once per process:
 * the dev server registers again after a reload.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  (await import('@/lib/devices/peer')).stampPeers();
  const g = globalThis as typeof globalThis & { __pofStarted?: boolean };
  if (g.__pofStarted) return;
  const { logger } = await import('@/lib/logger');
  try {
    const { markInterruptedThoughts } = await import('@/lib/dispatch/runner');
    const flipped = markInterruptedThoughts();
    g.__pofStarted = true; // a start that failed is tried again
    if (flipped > 0) logger.info(`[dispatch] ${flipped} thought${flipped === 1 ? '' : 's'} marked interrupted after the restart`);
  } catch (err) {
    logger.warn(`[dispatch] restart scan failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  (await import('@/lib/copies/start')).startSafeCopies();
}
