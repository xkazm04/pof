/**
 * Server-only: warnings and errors also go to `<database folder>/logs/poof.log`, one line each with the time, so a
 * failure can be read after the terminal is gone. At 5 MB the file becomes `poof.log.1` (replacing the older one). It
 * never throws. Off in tests unless one asks (`POF_LOG_FILE=1`, or `force`).
 *
 * No secret or text of the owner's belongs in it: fields with such names are withheld, and tokens and the input a JSON
 * parser quotes are cut out of every line. Stacks are not written.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import type { LogSink } from '@/lib/logger';

export const LOG_MAX_BYTES = 5 * 1024 * 1024;
const MAX_LINE = 2000;
const WITHHELD = /token|cookie|authori[sz]ation|secret|password|api.?key|body|prompt|text|content|note|thought|answer/i;

const g = globalThis as typeof globalThis & { __pofLogSink?: LogSink; __pofCalls?: AsyncLocalStorage<string> };
/** Which call is being answered (`withRoute` enters it, `apiError` reads it). */
g.__pofCalls ??= new AsyncLocalStorage<string>();

function words(a: unknown): string {
  if (a instanceof Error) return `${a.name}: ${a.message}`;
  if (typeof a !== 'object' || a === null) return String(a);
  try {
    return JSON.stringify(a, (key, value: unknown) => (WITHHELD.test(key) ? '[withheld]' : value instanceof Error ? value.message : value)) ?? '';
  } catch {
    return '[an object]';
  }
}

export function scrub(line: string): string {
  return line
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [withheld]')
    .replace(/\b(token|secret|password|cookie|api[_-]?key|authorization)(["']?\s*[=:]\s*["']?)[^\s"'&,;}]+/gi, '$1$2[withheld]')
    .replace(/\b(sk|xi|ghp|github_pat)[-_][A-Za-z0-9_-]{16,}/g, '[withheld]')
    .replace(/(Unexpected .*?|")(?:, )?".*"(\.\.\.)? is not valid JSON/g, 'the input is not valid JSON')
    .slice(0, MAX_LINE);
}

export interface LogFileOptions {
  force?: boolean;
  maxBytes?: number;
}

export function startLogFile(file: string, opts: LogFileOptions = {}): void {
  if (process.env.VITEST && process.env.POF_LOG_FILE !== '1' && !opts.force) return;
  const max = opts.maxBytes ?? LOG_MAX_BYTES;
  g.__pofLogSink = (level, args) => {
    try {
      const line = `${new Date().toISOString()} ${level.toUpperCase()} ${scrub(args.map(words).join(' '))}\n`;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
      if (size > 0 && size + Buffer.byteLength(line) > max) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, line);
    } catch { /* a log that cannot be written must not break what it reports on */ }
  };
}

/** For tests. */
export function stopLogFile(): void {
  delete g.__pofLogSink;
}
