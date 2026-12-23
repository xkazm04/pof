/**
 * Server-only: parse a JSON file another lane wrote. Lanes run on Windows, and PowerShell's `Set-Content` /
 * `Out-File` write UTF-8 with a BOM or UTF-16, which a bare `JSON.parse(readFileSync(f, 'utf8'))` rejects:
 * an ask would read as "unreadable" and an `answers.json` as unusable (which also blocks the answer writer).
 */
import fs from 'node:fs';

/** The text of a file another lane wrote: UTF-8 with or without a byte order mark, or UTF-16. */
export function decodeLaneText(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

/** `decodeLaneText` of a file; null when it is absent. Any other refusal throws, so a caller can name it. */
export function readLaneTextOrNull(file: string): string | null {
  try { return decodeLaneText(fs.readFileSync(file)); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

export function decodeLaneJson(buf: Buffer): unknown {
  const text = decodeLaneText(buf);
  try {
    return JSON.parse(text);
  } catch (err) {
    const fixed = escapeWindowsPaths(text);
    if (fixed !== text) {
      try { return JSON.parse(fixed); } catch { /* the repair did not help: report the original problem */ }
    }
    throw err;
  }
}

/**
 * A lane that writes "C:\Users\x\a.png" with single backslashes produces text no JSON parser accepts (\U and \k are
 * not escapes), which would hide a design question from the owner. Retry once with the backslashes of every
 * drive-letter path run doubled (already-doubled ones stay doubled). Only a failed parse gets here, and only text
 * that starts with a drive letter and colon is touched, so a legitimate newline escape in a sentence is never rewritten.
 */
function escapeWindowsPaths(text: string): string {
  return text.replace(/[A-Za-z]:\\[^"\r\n]*/g, (run) => run.replace(/\\\\|\\/g, '\\\\'));
}

export function readLaneJsonFile(file: string): unknown {
  return decodeLaneJson(fs.readFileSync(file));
}
