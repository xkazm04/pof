/**
 * Server-only: what a decision's checks say about it, and when a claim is proven. A check is one name on one decision,
 * and only its newest result speaks: a check that passes never hides another check of the same decision that fails.
 * A pass proves nothing by the writer's word: it needs a file Poof can read (`@/lib/floor/read/proofFile`).
 *
 * One reading for the snapshot (and so for readiness, the rooms, the Hall and the record pages), a game's own records
 * and the answers of the writes. Derived when read, never stored.
 */
import { proofFile, NAMES_NO_FILE, type ProofFile } from '@/lib/floor/read/proofFile';
import { placesOf, type PlacesDeps } from '@/lib/floor/read/places';
import { DIMENSION_RENAMES, RETIRED_DIMENSIONS } from '@pof-std/contracts';
import type { EvidenceRow } from './statusDb';

/** The id a reader shows for a stored id: its rename, a retired id's home, or itself. */
export function wireDimension(id: string): string {
  return DIMENSION_RENAMES[id] ?? RETIRED_DIMENSIONS[id] ?? id;
}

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

/** The file a reference of one game names, with the game's folders looked up once and only when first asked. */
export function fileReader(gameId: string, places?: PlacesDeps): (ref: string | null | undefined) => ProofFile {
  let at = places;
  return (ref) => proofFile(gameId, ref, (at ??= placesOf(gameId)));
}

export type ProofRead = ReturnType<typeof fileReader>;

/**
 * Why the checks of a decision do not let it read as proven; empty when nothing stands against it. A failing check
 * always counts. With `claimed` (the decision reads proven or locked, or a write says a check passed), one passing
 * check must also name a file Poof can read.
 */
export function unprovenReasons(latest: readonly EvidenceRow[], claimed: boolean, file: ProofRead): string[] {
  const failing = latest.filter((e) => e.passed !== 1).map((e) => `The check "${e.name}" fails.`);
  if (!claimed) return failing;
  const passing = latest.filter((e) => e.passed === 1);
  const read = passing.map((e) => ({ e, f: file(e.run_ref) }));
  if (read.some((x) => x.f.ok)) return failing;
  const gaps = read.map(({ e, f }) => (f.ok ? '' : f.why === NAMES_NO_FILE ? `The check "${e.name}" ${f.why}.` : `The check "${e.name}": ${f.why}.`));
  // With no pass at all a failing check already says why; without one either, nothing was ever checked.
  return [...failing, ...gaps, ...(passing.length || failing.length ? [] : ['No passing check is recorded.'])];
}

/** How a game's own record part stands as proof: only a part reported done can be proven. */
export function partProof(part: { state: string; proof?: string }, file: ProofRead): { proven: boolean; why?: string } {
  if (part.state !== 'done') return { proven: false };
  const f = file(part.proof);
  return f.ok ? { proven: true } : { proven: false, why: f.why };
}
