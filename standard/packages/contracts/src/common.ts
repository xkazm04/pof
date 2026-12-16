/**
 * Shared primitives of every Standard wire format, and the one parse-result shape they all return.
 *
 * Browser-safe: no Node builtins. Optional keys are OMITTED, never `null`; zod's `.optional()`
 * already refuses `null`, so a `null` optional key is a malformed document everywhere.
 */
import { z } from 'zod';

/** The version of the Standard these contracts belong to. */
export const STANDARD_VERSION = '0.1.0';

/** Lowercase id: a letter or digit, then 1..62 letters, digits or hyphens (2..63 chars total). */
export const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, 'must be a slug: [a-z0-9][a-z0-9-]{1,62}');

/** `major.minor.patch` with an optional `-prerelease`; no build metadata. */
export const SemVer = z
  .string()
  .regex(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/,
    'must be a semver: major.minor.patch[-prerelease]',
  );

/** 64 lowercase hex characters. */
export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/, 'must be a sha256: 64 lowercase hex characters');

/** Why a string is not a RelPath, or null when it is one. Exported for the tests and for readers. */
export function relPathProblem(p: string): string | null {
  if (p.length === 0) return 'must be a non-empty path';
  if (p.includes('\\')) return 'must use forward slashes (no backslash)';
  if (p.startsWith('/')) return 'must be relative (no leading /)';
  if (/^[A-Za-z]:/.test(p)) return 'must be relative (no drive letter)';
  const segments = p.split('/');
  if (segments.includes('..')) return 'must not contain a .. segment';
  if (segments.includes('.')) return 'must not contain a . segment';
  if (segments.includes('')) return 'must not contain an empty segment';
  return null;
}

/**
 * A posix relative path: no leading `/`, no `..` segment, no backslash, no drive letter. Also no
 * `.` or empty segment, so one file has exactly one spelling (path uniqueness depends on it).
 */
export const RelPath = z.string().superRefine((p, ctx) => {
  const problem = relPathProblem(p);
  if (problem !== null) ctx.addIssue({ code: 'custom', message: problem });
});

/** ISO-8601 date-time in UTC (`Z` suffix; fractional seconds allowed, offsets refused). */
export const IsoTime = z.iso.datetime({ message: 'must be an ISO-8601 UTC date-time (…Z)' });

/** An absolute `https:` URL. */
export const HttpsUrl = z.url({ protocol: /^https$/, message: 'must be an https URL' });

/* ------------------------------------------------------------ parse results */

export interface ParseIssue {
  /** Dotted path to the offending value (`files.1.path`); `''` is the document root. */
  path: string;
  message: string;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; issues: ParseIssue[] };

/** Run a schema without throwing and flatten zod issues to `{ path, message }`. */
export function runParse<T>(schema: z.ZodType<T>, input: unknown): ParseResult<T> {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, value: r.data };
  return {
    ok: false,
    issues: r.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
  };
}

/** Report every repeat of a value in `values` (the first occurrence stands), at `<prefix>.<index>[.<key>]`. */
export function addDuplicateIssues(
  ctx: z.RefinementCtx,
  values: readonly string[],
  prefix: readonly (string | number)[],
  key: string | null,
  what: string,
): void {
  const seen = new Set<string>();
  values.forEach((v, i) => {
    if (seen.has(v)) {
      ctx.addIssue({
        code: 'custom',
        path: key === null ? [...prefix, i] : [...prefix, i, key],
        message: `duplicate ${what} ${JSON.stringify(v)}`,
      });
    }
    seen.add(v);
  });
}
