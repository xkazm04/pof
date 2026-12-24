/**
 * Server-only: keeps a copy of the database while Poof runs. One at the start when the data changed since the last good
 * copy, then at most one a day. Both run on a timer of their own, so neither a start nor a request waits for them.
 */
import { UI_TIMEOUTS } from '@/lib/constants';
import { logger } from '@/lib/logger';
import { resolveDbPath } from '@/lib/db';
import { listCopies } from './folder';
import { readPending } from './pending';
import { copyNow } from './service';

async function keep(reason: 'start' | 'daily'): Promise<void> {
  const dbPath = resolveDbPath();
  // A restore waiting for the next start must find the database free.
  if (readPending(dbPath)) return;
  const newest = listCopies(dbPath)[0];
  if (reason === 'daily' && newest && Date.now() - Date.parse(newest.at) < UI_TIMEOUTS.copyMaxAge) return;
  const r = await copyNow(reason, dbPath);
  if (!r.ok) logger.warn(`[copies] ${r.error}`);
  else if (r.data.copy) logger.info(`[copies] kept ${r.data.copy.name}`);
}

/** Call once at server start; a second call does nothing. */
export function startSafeCopies(): void {
  const g = globalThis as typeof globalThis & { __pofCopies?: boolean };
  if (g.__pofCopies) return;
  g.__pofCopies = true;
  const run = (reason: 'start' | 'daily') => () => {
    void keep(reason).catch((e) => logger.warn(`[copies] ${e instanceof Error ? e.message : String(e)}`));
  };
  setTimeout(run('start'), UI_TIMEOUTS.copyStartDelay).unref();
  setInterval(run('daily'), UI_TIMEOUTS.copyCheckInterval).unref();
}
