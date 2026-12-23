/**
 * Server-only: a stored row that can no longer be read is counted, named and said, never silently skipped. The healthy
 * rows are still shown; writing the damaged one again repairs it. Each row is logged once for each content it had.
 */
import { createHash } from 'node:crypto';
import { logger } from '@/lib/logger';

const said = new Set<string>();

/** One line in the log for a damaged row: once for a row and its content, not on every read. */
export function logDamaged(gameId: string, what: string, row: string, content: string | null | undefined, why?: string): void {
  const key = `${gameId}\u0000${what}\u0000${row}\u0000${createHash('sha1').update(content ?? '').digest('base64')}`;
  if (said.has(key)) return;
  said.add(key);
  logger.warn(`[status] ${gameId}: the stored ${what} "${row}" can not be read${why ? `: ${why}` : ''}`);
}

/** A stored JSON column: its value, or `ok: false` when the text is not JSON. A missing column is an `undefined` value. */
export function storedJson(text: string | null | undefined): { ok: true; value: unknown } | { ok: false } {
  if (text === null || text === undefined) return { ok: true, value: undefined };
  try { return { ok: true, value: JSON.parse(text) as unknown }; } catch { return { ok: false }; }
}

/** "a, b, c and 3 more". */
export function namesOf(names: readonly string[], shown = 5): string {
  const more = names.length - shown;
  return `${names.slice(0, shown).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

/** "1 record can not be read: Lantern. Ask the agent to write it again." */
export function cannotRead(noun: string, names: readonly string[]): string {
  const n = names.length, one = n === 1;
  return `${n} ${noun}${one ? '' : 's'} can not be read: ${namesOf(names)}. Ask the agent to write ${one ? 'it' : 'them'} again.`;
}
