/**
 * `fingerprint-unique`: is a candidate a different thing, or a reskin of one already in the ledger?
 *
 * The similarity logic is copied from the quest uniqueness guard it was first written for (see the
 * package README) and generalised from four fixed keys to any fingerprint keys:
 *  - SHAPE keys: when every one matches a ledger entry it is a duplicate (fails). When all but one
 *    match, there are at least three, and the tiebreak key (if one is set) matches too, it is a
 *    near duplicate (a warning finding; the check still passes).
 *  - the TITLE key: a title another entry already has is a duplicate (fails).
 *  - NOVELTY keys: a value that should be new (a mechanic) and that another entry already
 *    introduced is a warning finding.
 * Comparison ignores case and surrounding whitespace. A key absent on both sides is equal (two
 * candidates that both add no mechanic share that shape); absent on one side only is not.
 *
 * The registered check uses `DEFAULT_FINGERPRINT_OPTIONS`: `title` is the title key, `mechanic` is
 * a novelty key, and every other key of the candidate is a shape key. Pure.
 */
import type { CheckResult, CheckSubject, KnowhowCheck } from './types.ts';

export type FingerprintOptions = {
  /** The key compared as a title. Default `title`. */
  titleKey?: string;
  /** The shape keys. Default: every candidate key except the title, tiebreak and ignored keys. */
  shapeKeys?: readonly string[];
  /** A key that must also match before an all-but-one shape match counts as a near duplicate. */
  tiebreakKey?: string;
  /** Keys whose value must be new to the ledger. */
  noveltyKeys?: readonly string[];
  /** Keys never compared. */
  ignoreKeys?: readonly string[];
  /** The ledger entry that IS the candidate (re-scoring something already filed); it is skipped. */
  selfId?: string;
};

export const DEFAULT_FINGERPRINT_OPTIONS: FingerprintOptions = { titleKey: 'title', noveltyKeys: ['mechanic'] };

export type FingerprintCode = 'DUPLICATE_SHAPE' | 'NEAR_DUPLICATE' | 'DUPLICATE_TITLE' | 'VALUE_NOT_NEW';

export type FingerprintHit = {
  code: FingerprintCode;
  severity: 'error' | 'warn';
  /** The ledger entry it collides with. */
  ref: string;
  message: string;
};

type Fingerprint = Readonly<Record<string, string>>;

const norm = (s: string | undefined): string | undefined => (s === undefined ? undefined : s.trim().toLowerCase());
const has = (f: Fingerprint, k: string): boolean => Object.prototype.hasOwnProperty.call(f, k);
const valueOf = (f: Fingerprint, k: string): string | undefined => (has(f, k) ? f[k] : undefined);
const same = (a: Fingerprint, b: Fingerprint, k: string): boolean => norm(valueOf(a, k)) === norm(valueOf(b, k));

function listKeys(keys: readonly string[]): string {
  if (keys.length <= 1) return keys.join('');
  return `${keys.slice(0, -1).join(', ')} and ${keys[keys.length - 1]}`;
}

/** The shape keys the options name, or the candidate's own keys less the title, tiebreak and ignored ones. */
export function shapeKeysOf(candidate: Fingerprint, options: FingerprintOptions): string[] {
  if (options.shapeKeys !== undefined) return [...options.shapeKeys];
  const skip = new Set([options.titleKey ?? 'title', ...(options.tiebreakKey === undefined ? [] : [options.tiebreakKey]), ...(options.ignoreKeys ?? [])]);
  return Object.keys(candidate).filter((k) => !skip.has(k));
}

/** Every collision of `candidate` with an entry of `ledger`, in ledger order. Pure. */
export function compareFingerprint(
  candidate: Fingerprint,
  ledger: readonly { id: string; fingerprint: Fingerprint }[],
  options: FingerprintOptions = DEFAULT_FINGERPRINT_OPTIONS,
): FingerprintHit[] {
  const titleKey = options.titleKey ?? 'title';
  const shape = shapeKeysOf(candidate, options);
  const tiebreak = options.tiebreakKey;
  const hits: FingerprintHit[] = [];

  for (const entry of ledger) {
    if (options.selfId !== undefined && entry.id === options.selfId) continue;
    const g = entry.fingerprint;
    const matched = shape.filter((k) => same(candidate, g, k));
    const n = shape.length;

    if (n > 0 && matched.length === n) {
      hits.push({ code: 'DUPLICATE_SHAPE', severity: 'error', ref: entry.id, message: `DUPLICATE_SHAPE: same ${listKeys(shape)} as ${entry.id}` });
    } else if (n >= 3 && matched.length === n - 1 && (tiebreak === undefined || same(candidate, g, tiebreak))) {
      const differs = shape.filter((k) => !matched.includes(k));
      const also = tiebreak === undefined ? '' : ` and ${tiebreak} (${valueOf(candidate, tiebreak) ?? 'none'})`;
      hits.push({
        code: 'NEAR_DUPLICATE',
        severity: 'warn',
        ref: entry.id,
        message: `NEAR_DUPLICATE (warning): ${matched.length} of ${listKeys(shape)}${also} match ${entry.id}; only ${listKeys(differs)} differs`,
      });
    }

    const title = valueOf(candidate, titleKey);
    if (title !== undefined && norm(title) === norm(valueOf(g, titleKey))) {
      hits.push({ code: 'DUPLICATE_TITLE', severity: 'error', ref: entry.id, message: `DUPLICATE_TITLE: ${titleKey} "${title}" is already ${entry.id}'s` });
    }

    for (const k of options.noveltyKeys ?? []) {
      const v = valueOf(candidate, k);
      if (v !== undefined && same(candidate, g, k)) {
        hits.push({ code: 'VALUE_NOT_NEW', severity: 'warn', ref: entry.id, message: `VALUE_NOT_NEW (warning): ${k} "${v}" was already introduced by ${entry.id}` });
      }
    }
  }
  return hits;
}

export const fingerprintUniqueCheck: KnowhowCheck = {
  id: 'fingerprint-unique',
  title: 'The candidate is not a reskin of anything in the ledger',
  appliesTo: ['story', 'web', 'godot', 'ue5'],
  run(subject: CheckSubject): CheckResult {
    const candidate = subject.fingerprint;
    if (candidate === undefined || Object.keys(candidate).length === 0) {
      return { status: 'fail', findings: [{ message: 'no candidate fingerprint: nothing to compare' }] };
    }
    if (subject.ledger === undefined) {
      return { status: 'fail', findings: [{ message: 'no ledger: uniqueness is unmeasured (an empty ledger is a ledger; a missing one is not)' }] };
    }
    const hits = compareFingerprint(candidate, subject.ledger, DEFAULT_FINGERPRINT_OPTIONS);
    return {
      status: hits.some((h) => h.severity === 'error') ? 'fail' : 'pass',
      findings: hits.map((h) => ({ message: h.message, where: h.ref })),
    };
  },
};
