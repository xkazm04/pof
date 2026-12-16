/**
 * The check interface. A check is a pure function over a `CheckSubject`: it reads no file, calls
 * no model and keeps no state, so the same subject always gets the same answer. Each check reads
 * only the parts of the subject it needs; a check that finds nothing to read FAILS and says so,
 * because an unmeasured subject is not a passing one.
 */

/** Engines a check can speak for (the same closed list as `pof.framework/1` `engine`). */
export type CheckEngine = 'story' | 'web' | 'godot' | 'ue5';

export type CheckSubject = {
  /** Lines, passages, descriptions, on-screen copy: anything a player reads. */
  text?: { id: string; text: string }[];
  /** The candidate's identity, e.g. premise, coreVerb, mechanic, title. */
  fingerprint?: Record<string, string>;
  /** What already exists, each with its own fingerprint. */
  ledger?: { id: string; fingerprint: Record<string, string> }[];
  files?: { path: string; text: string }[];
};

export type CheckFinding = { message: string; where?: string };

export type CheckResult = { status: 'pass' | 'fail'; findings: CheckFinding[] };

export type KnowhowCheck = {
  /** A Slug, unique in the registry; a framework rule names it in `check`. */
  id: string;
  title: string;
  appliesTo: CheckEngine[];
  run(subject: CheckSubject): CheckResult;
};
