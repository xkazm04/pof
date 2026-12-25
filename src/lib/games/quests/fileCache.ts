/**
 * SERVER-ONLY (fs). A quest input file is read once while its stamp stays the same, across passes: a quest, a council
 * run or a table that did not change costs one `stat`. Only what `read` RETURNS is kept (a parse error included); a
 * throw (the file is locked or gone) is not, so it is tried again. Callers must not change what they get.
 */
import fs from 'node:fs';

/** `<mtime>:<ctime>:<size>` of a file, or null when it is not there. */
export function stampOf(abs: string): string | null {
  try {
    const st = fs.statSync(abs, { throwIfNoEntry: false });
    return st ? `${st.mtimeMs}:${st.ctimeMs}:${st.size}` : null;
  } catch { return null; }
}

const kept = new Map<string, { stamp: string; value: unknown }>();

/** `read()`, or what it answered before for this `kind` of the unchanged file. The stamp is taken BEFORE the read. */
export function readOnce<T>(abs: string, kind: string, read: () => T): T {
  const key = `${kind}\0${abs}`;
  const stamp = stampOf(abs);
  const hit = kept.get(key);
  if (stamp !== null && hit?.stamp === stamp) return hit.value as T;
  kept.delete(key);
  const value = read();
  if (stamp !== null) kept.set(key, { stamp, value });
  return value;
}

export type ParsedJson = { ok: true; value: unknown } | { ok: false; error: string };

/** A JSON file through `readOnce`. Throws when the file can not be opened. */
export function readJsonOnce(abs: string, kind: string, parse: (buf: Buffer) => unknown): ParsedJson {
  return readOnce(abs, kind, () => {
    const buf = fs.readFileSync(abs);
    try {
      return { ok: true, value: parse(buf) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
}
