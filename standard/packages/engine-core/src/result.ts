/**
 * The one result shape of engine-core: a value, or a list of issues that point at what is wrong.
 * Nothing in the core throws on bad input; every fallible entry point returns a `Result`.
 */

export type IssueCode =
  | 'invalid'
  | 'unknown-ref'
  | 'duplicate'
  | 'missing-file'
  | 'newer'
  | 'no-migration'
  | 'migration-failed'
  | 'hash-mismatch'
  | 'not-json';

export interface EngineIssue {
  /** The content file the issue is in (as the manifest lists it). Omitted for issues not tied to a file. */
  file?: string;
  /** Dotted path to the offending value inside the file or document; `''` is the root. */
  path: string;
  message: string;
  code: IssueCode;
}

export type Result<T> = { ok: true; value: T } | { ok: false; issues: EngineIssue[] };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail<T>(issues: EngineIssue[]): Result<T> {
  return { ok: false, issues };
}

export function issue(path: string, message: string, code: IssueCode = 'invalid', file?: string): EngineIssue {
  return file === undefined ? { path, message, code } : { file, path, message, code };
}

/** Join path segments into a dotted path (`skills.3.effects.0.id`). */
export function joinPath(...parts: (string | number)[]): string {
  return parts.filter((p) => p !== '').map(String).join('.');
}
