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
import { inherit, tracked, type Deps } from '@/lib/floor/read/deps';
import { contentSince, READ_BUDGET_BYTES, type Content } from '@/lib/floor/read/fingerprint';
import { DIMENSION_RENAMES, RETIRED_DIMENSIONS, type DecisionState } from '@pof-std/contracts';
import type { ProofPrint } from './recordShape';
import type { EvidenceRow, ProblemRow } from './statusDb';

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

/**
 * One read of a game's files: the file a reference names, and whether the file a check was written about is still what
 * it was. The game's folders are looked up once, and only when first asked.
 */
export function fileReader(gameId: string, places?: PlacesDeps) {
  let at: PlacesDeps | undefined;
  const where = () => (at ??= { ...(places?.pofDir ? {} : placesOf(gameId)), realDirs: new Map(), ...places });
  const budget = { left: READ_BUDGET_BYTES };
  // A file named twice is looked for once. What the look depended on is told again each time, so a part of the read
  // that is kept across requests (`@/lib/floor/read/keep`) still sees the file come and go.
  const once = <T>(kept: Map<string, { value: T; deps: Deps }>, key: string, look: () => T): T => {
    const hit = kept.get(key);
    if (hit) { inherit(hit.deps); return hit.value; }
    const looked = tracked(look);
    kept.set(key, looked);
    return looked.value;
  };
  const found = new Map<string, { value: ProofFile; deps: Deps }>(), compared = new Map<string, { value: Content; deps: Deps }>();
  return {
    file: (ref: string | null | undefined): ProofFile => once(found, ref ?? '', () => proofFile(gameId, ref, where())),
    /** Whether the file a claim was reported with is still what it was then. */
    since: (print: ProofPrint, at: string | undefined): Content =>
      once(compared, JSON.stringify([print, at]), () => contentSince(gameId, { ...print, at: at ?? null }, where(), budget, 'reported')),
    /** Absent for a check that names no file: there is no content to ask about. */
    content: (e: EvidenceRow): Content | undefined => {
      const stored = e.file_size != null;
      // A row with no print is asked where its reference points now: gone is known, unchanged never is.
      const named = stored ? undefined : proofFile(gameId, e.run_ref, where());
      if (!e.run_ref || (named && !named.ok && named.why === NAMES_NO_FILE)) return undefined;
      if (named && !named.ok) return { state: 'missing', words: named.why };
      return contentSince(gameId, {
        path: e.file_path ?? (named?.ok ? named.path : e.run_ref), home: e.file_home ?? null, size: e.file_size ?? null, mtime: e.file_mtime ?? null, hash: e.file_hash ?? null, at: e.at,
      }, where(), budget, 'checked');
    },
  };
}

export type ProofRead = ReturnType<typeof fileReader>;

/** The answer a check of this decision is about. None while a draft waits beside it: nobody knows which of the two was tested. */
export const standingAnswer = (d: { answer?: string | null; proposal?: string | null } | undefined): string | null => (d?.proposal ? null : d?.answer ?? null);

/** Stored with a check that was recorded while no answer stood: it is about none, so it proves none that comes later. */
export const NO_ANSWER = '';

/** Whether a check is about something else than `answer`, the one that stands. A row from before this was kept is never said to be. */
export const ofAnotherAnswer = (e: Pick<EvidenceRow, 'answer'>, answer: string | null | undefined): boolean => e.answer != null && answer != null && e.answer !== answer;

/**
 * Why the checks of a decision do not let it read as proven; empty when nothing stands against it. A failing check
 * always counts. With `claimed` (the decision reads proven or locked, or a write says a check passed), one passing
 * check must also name a file Poof can read, and no passing check's file may have changed or gone since it was checked:
 * such a check no longer speaks for the current file. A pass that is not about `answer`, the one that stands,
 * proves nothing about it, whatever file it names.
 */
export function unprovenReasons(latest: readonly EvidenceRow[], claimed: boolean, read: ProofRead, answer?: string | null): string[] {
  const failing = latest.filter((e) => e.passed !== 1).map((e) => `The check "${e.name}" fails.`);
  if (!claimed) return failing;
  const passed = latest.filter((e) => e.passed === 1);
  const passing = passed.filter((e) => !ofAnotherAnswer(e, answer));
  const moved = passing.flatMap((e) => {
    // Only a file that was seen when the check was written can have moved since.
    const c = e.file_size != null ? read.content(e) : undefined;
    return c && (c.state === 'changed' || c.state === 'missing') ? [`The check "${e.name}": ${c.words.replace(/\.$/, '')}.`] : [];
  });
  if (moved.length) return [...failing, ...moved];
  const found = passing.map((e) => ({ e, f: read.file(e.run_ref) }));
  if (found.some((x) => x.f.ok)) return failing;
  const gaps = found.map(({ e, f }) => (f.ok ? '' : f.why === NAMES_NO_FILE ? `The check "${e.name}" ${f.why}.` : `The check "${e.name}": ${f.why}.`));
  // With no pass at all a failing check already says why; without one either, nothing was ever checked.
  const earlier = passed.filter((e) => ofAnotherAnswer(e, answer)).map((e) => `The check "${e.name}" passed ${e.answer === NO_ANSWER ? 'before this answer was given' : 'for an earlier answer'}.`);
  return [...failing, ...gaps, ...earlier, ...(passed.length || failing.length ? [] : ['No passing check is recorded.'])];
}

/** What a writer reported. `print` and `at`: what its proof was, and when (a record's part keeps them). */
export interface Claim { state: string; proof?: string; print?: ProofPrint; at?: string }

/**
 * The state a decision reads as, from the stored one, the open problems on it and why its checks do not prove it. The
 * snapshot and the answers of the writes both ask here, so an agent is never told another state than the page shows.
 */
export function readsAs(stored: DecisionState, problems: readonly Pick<ProblemRow, 'severity'>[], unproven: readonly string[]): DecisionState {
  if (stored === 'na') return 'na';
  if (problems.some((p) => p.severity === 'blocked')) return 'blocked';
  return stored === 'evidenced' && (problems.length > 0 || unproven.length > 0) ? 'confirmed' : stored;
}

/**
 * How a claim stands as proof: a record's part, a story beat, a character's coverage item, an inventory item. Only one
 * reported done can be proven, and only while its file is what it was reported with. A claim with no print (a part from
 * before prints were kept, the items of the production) stands while its file is there.
 */
export function partProof(part: Claim, read: ProofRead): { proven: boolean; why?: string } {
  if (part.state !== 'done') return { proven: false };
  const f = read.file(part.proof);
  if (!f.ok) return { proven: false, why: f.why };
  const c = part.print && read.since(part.print, part.at);
  return c && (c.state === 'changed' || c.state === 'missing') ? { proven: false, why: c.words.replace(/\.$/, '') } : { proven: true };
}

/** An achievement is proven as a record's part is: implemented is done and its `proof` names a readable file. */
export const achievementProof = (a: { stages: { implemented: string }; proof?: string }, read: ProofRead) =>
  partProof({ state: a.stages.implemented, proof: a.proof }, read);
