/**
 * Server-only: a read of a store whose failure must not take the page with it. A store that was never written answers
 * nothing, quietly. One that fails answers nothing too, and says so once in the log, because "nothing made" on a page
 * would otherwise be the only sign of it.
 */
import { logger } from '@/lib/logger';

const said = new Set<string>();

/** `read()`, or `none` when it fails; `what` names in plain words what could not be read. */
export function storeRead<T>(what: string, none: T, read: () => T): T {
  try {
    return read();
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    const line = `[floor] could not read ${what}: ${why}`;
    if (!/^no such table/.test(why) && !said.has(line)) {
      said.add(line);
      logger.warn(line);
    }
    return none;
  }
}
