/**
 * Server-only (fs + git): PoF's reading of one game-written evidence file, for ANY engine (WP-H1). It accepts
 * `pof.evidence/1` and the legacy `pof.godot-evidence/1` (converted by `@pof-std/contracts` `parseAnyEvidence`),
 * at `<gameRoot>/<evidenceDir>/<kind>.json` (`evidenceDir` defaults to the contract's `EVIDENCE_DIR`,
 * `build/evidence`; a registered game may name another in `pof.game.json`).
 *
 * Verdict, in this order (the same rules as the Godot reader, `godot/readEvidence.ts`; first match wins):
 *  1. file absent                                    → deferred "no evidence yet"
 *  2. unparseable, an unknown schema, a kind or gameId
 *     mismatch, or an envelope the contract refuses
 *     (a missing required field, a `null` optional)  → fail
 *  3. game HEAD unknown (git rev-parse failed)        → deferred, reason names it
 *  4. `commit` does not name the game HEAD            → deferred "stale: evidence from <sha7>, HEAD <sha7>"
 *  5. `status: 'fail'`, or a pass that counts failures → fail
 *  6. a pass that gives no counts, or counted nothing → unverifiable: nothing shows that anything was checked
 *  7. otherwise                                       → pass
 *
 * `evidenceGap` asks the same of a file that a claim names as its proof, wherever it lies (`game-status/proof.ts`).
 *
 * Rule 4 accepts an abbreviated commit (the contract allows 7..64 hex): it names HEAD when HEAD starts with it.
 * The Godot reader compares full SHAs only; a legacy file always carries a full SHA, so its verdicts are unchanged.
 * `godot/` gives the build-health route its rows; the room Tech reads every game's files through `gameChecks.ts`.
 */
import path from 'node:path';
import {
  EVIDENCE_DIR, EVIDENCE_FORMAT, LEGACY_GODOT_EVIDENCE_FORMAT, parseAnyEvidence,
  type Evidence, type ParseIssue,
} from '@pof-std/contracts';
import type { Result } from '@/types/result';
import { gitHeadOf } from '@/lib/games/godot/readEvidence';
import { readLaneTextOrNull } from '@/lib/games/laneJson';

export { gitHeadOf };

/** PoF's reading of one evidence file. `evidence` (always `pof.evidence/1`) is present whenever the envelope was valid. */
export interface GameEvidenceVerdict {
  status: 'pass' | 'fail' | 'unverifiable' | 'deferred';
  detail: string;
  reason?: string;
  evidence?: Evidence;
}

export interface ReadGameEvidenceDeps {
  /** Full SHA of the game repo HEAD, or null when unknown. Default: `git -C <root> rev-parse HEAD`. */
  headOf?: (root: string) => string | null;
  /** File text, or null when the file does not exist. Throws for any other read error. */
  readFile?: (p: string) => string | null;
  /** When set, the envelope's `gameId` must be it, or one of them. */
  gameId?: string | readonly string[];
  /** Game-root-relative evidence folder (posix). Default `EVIDENCE_DIR` (`build/evidence`). */
  evidenceDir?: string;
}

/** The two kinds whose pass is the L2 (static) verdict of an evidence-graded game (godot, web, story). */
export const EVIDENCE_L2_KINDS: readonly string[] = ['lint', 'unit-tests'];

export function gameEvidencePath(root: string, kind: string, evidenceDir: string = EVIDENCE_DIR): string {
  return path.join(root, ...evidenceDir.split('/'), `${kind}.json`);
}


const sha7 = (s: string): string => s.slice(0, 7);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const issuesText = (issues: readonly ParseIssue[]): string =>
  issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ');

/** Validate an evidence file's text: either envelope, for `kind` and `gameId` when given. Pure. */
export function parseGameEvidence(text: string, kind?: string, gameId?: string | readonly string[]): Result<Evidence, string> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `unparseable JSON: ${(e as Error).message}` };
  }
  if (!isObj(raw)) return { ok: false, error: 'not a JSON object' };
  if (raw.schema !== EVIDENCE_FORMAT && raw.schema !== LEGACY_GODOT_EVIDENCE_FORMAT) {
    return { ok: false, error: `schema ${JSON.stringify(raw.schema)}, expected ${EVIDENCE_FORMAT} or ${LEGACY_GODOT_EVIDENCE_FORMAT}` };
  }
  if (kind !== undefined && raw.kind !== kind) return { ok: false, error: `kind ${JSON.stringify(raw.kind)}, expected ${kind}` };
  // Named before the contract parse so the reason reads like the Godot reader's (the contract says "expected undefined").
  for (const k of ['counts', 'metrics', 'artifacts'] as const) {
    if (raw[k] === null) return { ok: false, error: `${k} is null: absent optional keys are omitted, never null` };
  }
  const parsed = parseAnyEvidence(raw);
  if (!parsed.ok) return { ok: false, error: `${String(raw.schema)}: ${issuesText(parsed.issues)}` };
  const ids = typeof gameId === 'string' ? [gameId] : gameId;
  if (ids && !ids.includes(parsed.value.gameId)) return { ok: false, error: `gameId ${parsed.value.gameId}, expected ${[...new Set(ids)].join(' or ')}` };
  return { ok: true, data: parsed.value };
}

/** Does the evidence's (possibly abbreviated) commit name `head`? */
export function commitNamesHead(commit: string, head: string): boolean {
  const c = commit.toLowerCase();
  const h = head.toLowerCase();
  return c.length >= 7 && h.startsWith(c);
}

/** A writer that sets the wrong status must not certify a run with failures: the counts are the finer record. */
export const evidenceFails = (e: Evidence): boolean => e.status === 'fail' || (e.counts?.failed ?? 0) > 0;

/** Why a result that does not fail is no pass either; undefined when it counted something. What was skipped was not checked. */
export function uncounted(e: Evidence): string | undefined {
  if (!e.counts) return 'does not say what it counted';
  return e.counts.passed + e.counts.failed === 0 ? 'counted nothing' : undefined;
}

/** A check file is small: a longer one is not read as one. */
export const EVIDENCE_MAX_BYTES = 1024 * 1024;
/** Where a file too long to be read whole is asked for its format. */
export const EVIDENCE_START_BYTES = 4096;

/** Nothing is written in it: no text, or an empty object, list or value. */
export const isBlank = (text: string): boolean => /^(?:\{\s*\}|\[\s*\]|null|"\s*")?$/.test(text.trim());

/** Whether a text, or the start of one, names an evidence format. */
export const namesEvidence = (text: string): boolean => /"schema"\s*:\s*"pof\.(?:godot-)?evidence\//.test(text);

/** Whether a whole text means to be a check file, also when it is damaged or of a version Poof does not know. */
export function claimsEvidence(text: string): boolean {
  if (!namesEvidence(text)) return false;
  try {
    const raw: unknown = JSON.parse(text);
    // Another document may quote one: only its own format counts.
    return isObj(raw) && typeof raw.schema === 'string' && /^pof\.(?:godot-)?evidence\//.test(raw.schema);
  } catch {
    return true;
  }
}

/** What a check file has to be about to prove a claim. */
export interface EvidenceAbout {
  gameId: readonly string[];
  /** The commit that had to be tested; null when nobody knows it. */
  commit: string | null;
  /** `commit` is the one the game was at when the claim was recorded, not the one it is at now. */
  recorded: boolean;
}

/** Why a check file does not show a pass, to be said after the file's name. `failed`: it says that the check failed. */
export interface EvidenceGap { why: string; failed?: true }

/** A check file proves only what it says: undefined when it says that something was counted and passed on that commit. Pure. */
export function evidenceGap(text: string, about: EvidenceAbout): EvidenceGap | undefined {
  if (isBlank(text)) return { why: 'is empty, so it shows nothing' };
  const read = parseGameEvidence(text, undefined, about.gameId);
  if (!read.ok) return { why: `is not a check file Poof can read (${EVIDENCE_FORMAT}): ${read.error}` };
  const e = read.data;
  if (evidenceFails(e)) return { why: 'says itself that the check failed', failed: true };
  const nothing = uncounted(e);
  if (nothing) return { why: `${nothing}, so it shows no pass` };
  const ran = `ran on commit ${sha7(e.commit)}`;
  if (!about.commit) return { why: `${ran}, and it is not known which commit the game is at` };
  if (commitNamesHead(e.commit, about.commit)) return undefined;
  return { why: about.recorded ? `${ran}, and the game was at ${sha7(about.commit)} when it was recorded` : `${ran}, and the game is at ${sha7(about.commit)}` };
}

function countsText(e: Evidence): string {
  return e.counts ? ` (${e.counts.passed} passed, ${e.counts.failed} failed, ${e.counts.skipped} skipped)` : '';
}

/** Read and judge `<root>/<evidenceDir>/<kind>.json`. Never throws. */
export function readGameEvidence(root: string, kind: string, deps: ReadGameEvidenceDeps = {}): GameEvidenceVerdict {
  const file = gameEvidencePath(root, kind, deps.evidenceDir);
  let text: string | null;
  try {
    text = (deps.readFile ?? readLaneTextOrNull)(file);
  } catch (e) {
    return { status: 'fail', detail: `${kind}: evidence unreadable`, reason: `${file}: ${(e as Error).message}` };
  }
  if (text === null) return { status: 'deferred', detail: `${kind}: no evidence yet`, reason: `no evidence yet: ${file} is absent` };

  const parsed = parseGameEvidence(text, kind, deps.gameId);
  if (!parsed.ok) return { status: 'fail', detail: `${kind}: evidence malformed`, reason: `${file}: ${parsed.error}` };
  const evidence = parsed.data;

  const head = (deps.headOf ?? gitHeadOf)(root);
  if (head === null) {
    return { status: 'deferred', detail: `${kind}: game HEAD unknown`, reason: `cannot read the game HEAD (git -C ${root} rev-parse HEAD failed), so evidence from ${sha7(evidence.commit)} cannot be dated`, evidence };
  }
  if (!commitNamesHead(evidence.commit, head)) {
    return { status: 'deferred', detail: `${kind}: stale evidence`, reason: `stale: evidence from ${sha7(evidence.commit)}, HEAD ${sha7(head)}`, evidence };
  }
  if (evidence.status === 'fail') {
    return { status: 'fail', detail: `${kind}: ${evidence.summary}${countsText(evidence)}`, reason: `${kind} failed at ${sha7(head)}: ${evidence.summary}`, evidence };
  }
  if (evidenceFails(evidence)) {
    return { status: 'fail', detail: `${kind}: ${evidence.summary}${countsText(evidence)}`, reason: `${kind} says pass at ${sha7(head)} but counts ${evidence.counts?.failed} failed`, evidence };
  }
  const nothing = uncounted(evidence);
  if (nothing) {
    return { status: 'unverifiable', detail: `${kind}: ${evidence.summary}${countsText(evidence)}`, reason: `${kind} says pass at ${sha7(head)} but ${nothing}`, evidence };
  }
  return { status: 'pass', detail: `${kind}: ${evidence.summary}${countsText(evidence)} at ${sha7(head)}`, evidence };
}
