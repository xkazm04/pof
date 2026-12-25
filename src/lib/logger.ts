/**
 * Centralized logger — thin wrapper over console that can be swapped
 * for structured logging (e.g. pino, winston) without touching call sites.
 *
 * Use this instead of raw console.log / console.warn / console.info.
 * console.error is allowed by ESLint since it's the standard error path.
 *
 * Pages use it too, so it holds no server code. The server hangs its log file on `globalThis.__pofLogSink`
 * (`@/lib/logFile`): on the global, because Next builds routes and the start hook as separate module graphs.
 */

/* eslint-disable no-console */

export type LogSink = (level: 'warn' | 'error', args: readonly unknown[]) => void;

const g = globalThis as typeof globalThis & { __pofLogSink?: LogSink; __pofLastError?: string };

/** Keeps the words of the error being logged until this synchronous run is over. */
function remember(args: readonly unknown[]): void {
  const said = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : '')).join(' ');
  g.__pofLastError = said;
  queueMicrotask(() => { if (g.__pofLastError === said) g.__pofLastError = undefined; });
}

/**
 * The one line of a failed answer (`apiError`), unless the same words were logged a moment ago. It is not
 * `logger.error`, so that whoever counts what a module logs does not count its answer too.
 */
export function logFailedAnswer(line: string, words: string): void {
  if (g.__pofLastError?.includes(words)) return;
  console.error(line);
  g.__pofLogSink?.('error', [line]);
}

export const logger = {
  info: (...args: unknown[]) => console.info(...args),
  warn: (...args: unknown[]) => { console.warn(...args); g.__pofLogSink?.('warn', args); },
  debug: (...args: unknown[]) => console.debug(...args),
  log: (...args: unknown[]) => console.log(...args),
  error: (...args: unknown[]) => { console.error(...args); g.__pofLogSink?.('error', args); remember(args); },
} as const;
