/**
 * Server-only: what a decision's checks say about it, and when a claim is proven. A check is one name on one decision,
 * and only its newest result speaks: a check that passes never hides another check of the same decision that fails.
 * A pass proves nothing by the writer's word: it needs a file Poof can read (`@/lib/floor/read/proofFile`), and the file
 * proves only what it says. A check's file is a check file (`pof.evidence/1`) that passed, counted something and ran on the
 * commit the game was at when the check was recorded (`evidenceGap`).
 *
 * One reading for the snapshot (and so for readiness, the rooms, the Hall and the record pages), a game's own records
 * and the answers of the writes. Derived when read, never stored.
 */
import fs from 'node:fs';
import path from 'node:path';
import { proofFile, NAMES_NO_FILE, type ProofFile } from '@/lib/floor/read/proofFile';
import { placesOf, type PlacesDeps } from '@/lib/floor/read/places';
import { dependOnFile, inherit, tracked, type Deps } from '@/lib/floor/read/deps';
import { contentSince, headWatched, READ_BUDGET_BYTES, type Content } from '@/lib/floor/read/fingerprint';
import { claimsEvidence, EVIDENCE_MAX_BYTES, EVIDENCE_START_BYTES, evidenceGap, isBlank, namesEvidence, type EvidenceAbout, type EvidenceGap } from '@/lib/games/evidence/readEvidence';
import { gameRootFor } from '@/lib/games/gameRoot';
import { decodeLaneText } from '@/lib/games/laneJson';
import { readGameManifestAt, rootKey } from '@/lib/games/registered/gameFolder';
import { BUILT_IN_GAME_IDS } from '@/lib/games/types';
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

type FoundFile = Extract<ProofFile, { ok: true }>;

/** The ids a check file in this folder may name: the one asked for, the manifest's, and a built-in game's bound to the same folder. */
function idsAt(gameId: string, root: string | null): string[] {
  if (!root) return [gameId];
  dependOnFile(path.join(root, 'pof.game.json'));
  const manifest = readGameManifestAt(root);
  const bound = BUILT_IN_GAME_IDS.filter((id) => { const r = gameRootFor(id); return r !== null && rootKey(r) === rootKey(root); });
  return [...new Set([gameId, ...(manifest.ok ? [manifest.data.id] : []), ...bound])];
}

/** A file's whole text; null when it can not be opened. */
function textOf(f: FoundFile): string | null {
  dependOnFile(f.abs);
  try { return decodeLaneText(fs.readFileSync(f.abs)); } catch { return null; }
}

/**
 * How a file of any size opens, past the blanks it may start with: '' when nothing but blanks is in it, null when it can
 * not be opened. A picture or a page is known by its first bytes, so only a run of blanks is read on.
 */
function openingOf(f: FoundFile): string | null {
  dependOnFile(f.abs);
  try {
    const fd = fs.openSync(f.abs, 'r');
    try {
      const buf = Buffer.alloc(EVIDENCE_START_BYTES);
      let n = fs.readSync(fd, buf), text = '';
      const decoder = new TextDecoder(buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : 'utf-8');
      for (; n > 0 && text.length < EVIDENCE_START_BYTES; n = fs.readSync(fd, buf)) text = (text + decoder.decode(buf.subarray(0, n), { stream: true })).trimStart();
      return text;
    } finally {
      fs.closeSync(fd);
    }
  } catch { return null; }
}

const TOO_LARGE: EvidenceGap = { why: 'is too large to be a check file' };
const EMPTY: EvidenceGap = { why: 'is empty, so it shows nothing' };

/**
 * One read of a game's files: the file a reference names, what it shows, and whether the file a check was written about is
 * still what it was. The game's folders, its ids and its commit are looked up once, and only when first asked.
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
  const judged = new Map<string, { value: EvidenceGap | undefined; deps: Deps }>();
  const ids = new Map<string, { value: string[]; deps: Deps }>(), heads = new Map<string, { value: string | null; deps: Deps }>();
  const rootNow = (): string | null => { const { gameRoot } = where(); return gameRoot === undefined ? gameRootFor(gameId) : gameRoot; };
  /** What a check file has to be about. Git is asked only for a claim that kept no commit of its own: it is held against the present one. */
  const about = (commit: string | null | undefined): EvidenceAbout => {
    const names = once(ids, '', () => idsAt(gameId, rootNow()));
    if (commit) return { gameId: names, commit, recorded: true };
    return { gameId: names, commit: once(heads, '', () => { const root = rootNow(); return root ? headWatched(root) : null; }), recorded: false };
  };
  return {
    file: (ref: string | null | undefined): ProofFile => once(found, ref ?? '', () => proofFile(gameId, ref, where())),
    /** Why the file a check names does not show that it passed. `commit`: the one the game was at when the check was recorded. */
    check: (f: FoundFile, commit: string | null | undefined): EvidenceGap | undefined => once(judged, JSON.stringify(['check', f.abs, commit ?? null]), () => {
      if (f.size > EVIDENCE_MAX_BYTES) return TOO_LARGE;
      const text = textOf(f);
      return text === null ? { why: 'can not be opened' } : evidenceGap(text, about(commit));
    }),
    /**
     * Why the file that a claim of done names shows nothing. It may be any work (a picture, a model, a page): that is there
     * to be looked at, and is not judged. An empty file is no work, and a check file proves only what it says. Both are known
     * by what is in them, never by the file's size or name.
     */
    shown: (f: FoundFile, commit: string | null | undefined): EvidenceGap | undefined => once(judged, JSON.stringify(['shown', f.abs, commit ?? null]), () => {
      const opening = openingOf(f);
      if (opening === null) return { why: 'can not be opened' };
      if (!opening) return EMPTY;
      // A page may quote a check file; one that opens as an object does is the thing itself.
      const check = /\.json$/i.test(f.path) || opening.startsWith('{');
      if (!check && !/^(?:["[]|null\s*$)/.test(opening)) return undefined;
      if (f.size > EVIDENCE_MAX_BYTES) return check && namesEvidence(opening) ? TOO_LARGE : undefined;
      const text = textOf(f);
      if (text === null) return { why: 'can not be opened' };
      if (isBlank(text)) return EMPTY;
      return check && claimsEvidence(text) ? evidenceGap(text, about(commit)) : undefined;
    }),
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
 * check must also name a check file that shows it, and no passing check's file may have changed or gone since it was checked:
 * such a check no longer speaks for the current file. A file that says its check failed stands against the word that it
 * passed, whatever else passed. A pass that is not about `answer`, the one that stands, proves nothing about it, whatever
 * file it names.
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
  const found = passing.map((e) => {
    const f = read.file(e.run_ref);
    const gap: EvidenceGap | undefined = f.ok ? read.check(f, e.file_commit) : { why: f.why };
    const words = !gap ? '' : f.ok ? `The check "${e.name}": ${f.path} ${gap.why}.` : gap.why === NAMES_NO_FILE ? `The check "${e.name}" ${gap.why}.` : `The check "${e.name}": ${gap.why}.`;
    return { gap, words };
  });
  if (found.some((x) => !x.gap)) return [...failing, ...found.filter((x) => x.gap?.failed).map((x) => x.words)];
  const gaps = found.map((x) => x.words);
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
 * before prints were kept, the items of the production) stands while its file is there. An empty file shows nothing, and a
 * check file only what it says.
 */
export function partProof(part: Claim, read: ProofRead): { proven: boolean; why?: string } {
  if (part.state !== 'done') return { proven: false };
  const f = read.file(part.proof);
  if (!f.ok) return { proven: false, why: f.why };
  const c = part.print && read.since(part.print, part.at);
  if (c && (c.state === 'changed' || c.state === 'missing')) return { proven: false, why: c.words.replace(/\.$/, '') };
  const gap = read.shown(f, part.print?.commit);
  return gap ? { proven: false, why: `${f.path} ${gap.why}` } : { proven: true };
}

/** An achievement is proven as a record's part is: implemented is done and its `proof` names a readable file. */
export const achievementProof = (a: { stages: { implemented: string }; proof?: string }, read: ProofRead) =>
  partProof({ state: a.stages.implemented, proof: a.proof }, read);
