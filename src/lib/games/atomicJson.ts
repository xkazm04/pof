/**
 * Server-only (fs): the one write discipline for the owner's answers: the Cockpit's verdict files (spark
 * game-cockpit, 2026-12-13), `decisions/writeAnswer.ts` and the intake's design files.
 *
 *  - Atomic: the whole document goes to a unique temp file in the same folder, then is renamed over the target
 *    (a few retries: Windows refuses a rename while a reader holds the target open). A reader sees the old file or
 *    the new one, never half of one.
 *  - Serialised in this process (`serialised`), so two quick submits cannot both read the same base.
 *  - History: a replaced entry is appended to a `*.history.jsonl` beside the file, so nothing is lost.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return; } catch (e) {
      if (i >= 8) throw e;
      await sleep(25 * (i + 1));
    }
  }
}

/** Writes `text` to `file` through a temp file in the same folder; throws when it cannot. */
export async function writeTextAtomic(file: string, text: string): Promise<void> {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, text);
    await renameWithRetry(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* nothing to clean */ }
    throw e;
  }
}

/** `writeTextAtomic` for a caller that can not await (a synchronous DB decision): fewer, shorter waits (150 ms in all). */
export function writeTextAtomicSync(file: string, text: string): void {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmp, file); return; } catch (e) {
        if (i >= 3) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * (i + 1));
      }
    }
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* nothing to clean */ }
    throw e;
  }
}

/** Appends one JSON line per replaced entry to `<dir>/<name>`. */
export function appendHistory(file: string, lines: readonly unknown[]): void {
  if (lines.length === 0) return;
  fs.appendFileSync(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
}

let chain: Promise<unknown> = Promise.resolve();

/** Runs `fn` after every earlier serialised write in this process has settled. */
export function serialised<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn);
  chain = run.catch(() => undefined);
  return run;
}
