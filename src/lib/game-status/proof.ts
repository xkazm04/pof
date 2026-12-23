/**
 * Server-only: what a decision's checks say about it. A check is one name on one decision, and only its newest result
 * speaks: a check that passes never hides another check of the same decision that fails.
 *
 * One reading for the snapshot (and so for readiness, the rooms, the Hall and the record pages), the write's answer
 * and the Hall's failing checks. Derived when read, never stored.
 */
import type { EvidenceRow } from './statusDb';

/** The id of one check: its decision's current id and its name. */
export const checkKey = (dimension: string, name: string): string => `${dimension}\u0000${name}`;

/**
 * The newest result of each check, grouped by decision. `rows` come oldest first (`ORDER BY at, rowid`); `dimOf` maps
 * a stored id to the current one.
 */
export function latestChecks<R extends EvidenceRow>(rows: readonly R[], dimOf: (id: string) => string): Map<string, R[]> {
  const latest = new Map<string, R>();
  for (const e of rows) latest.set(checkKey(dimOf(e.dimension), e.name), e);
  const out = new Map<string, R[]>();
  for (const e of latest.values()) {
    const dim = dimOf(e.dimension);
    out.set(dim, [...(out.get(dim) ?? []), e]);
  }
  return out;
}

/** Why the checks of a decision do not let it read as proven; empty when nothing stands against it. */
export function unprovenReasons(latest: readonly EvidenceRow[]): string[] {
  return latest.filter((e) => e.passed !== 1).map((e) => `The check "${e.name}" fails.`);
}
