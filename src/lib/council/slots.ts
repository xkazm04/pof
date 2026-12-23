/**
 * The machine-wide cap on concurrent council CLI children (default 3), held as slot files in the
 * temp directory (the `codex-draw.mjs` pattern): a slot is taken with an exclusive create and
 * holds the owning process's PID, so a slot left by a dead process (a server crash) is reclaimed
 * on the next take. Every Poof server process on the machine shares the same slots.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const COUNCIL_SLOTS = 3;
/** How often a waiting seat looks for a free slot. */
export const SLOT_POLL_MS = 1000;
/** A slot file older than this is reclaimed even if its PID looks alive (PID reuse guard). */
export const SLOT_STALE_MS = 2 * 60 * 60 * 1000;

/** An empty slot file younger than this is one its owner is just writing its id into. */
export const SLOT_WRITE_MS = 10_000;

export function defaultSlotDir(): string {
  return path.join(os.tmpdir(), 'poof-council-slots');
}

export function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function reclaimIfStale(file: string): void {
  try {
    const st = fs.statSync(file);
    const text = fs.readFileSync(file, 'utf8').trim();
    const pid = Number(text);
    if (!text && Date.now() - st.mtimeMs < SLOT_WRITE_MS) return;
    if (Date.now() - st.mtimeMs > SLOT_STALE_MS || !pidAlive(pid)) fs.rmSync(file, { force: true });
  } catch {
    /* gone already */
  }
}

function tryTake(dir: string, slots: number): string | undefined {
  for (let i = 0; i < slots; i++) {
    const f = path.join(dir, `slot-${i}`);
    if (fs.existsSync(f)) reclaimIfStale(f);
    try {
      const fd = fs.openSync(f, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      return f;
    } catch {
      /* taken */
    }
  }
  return undefined;
}

/**
 * Wait for a free slot; resolves with its release function, or rejects when `signal` aborts
 * first. Release is idempotent.
 */
export async function acquireSlot(signal: AbortSignal, opts: { dir?: string; slots?: number } = {}): Promise<() => void> {
  const dir = opts.dir ?? defaultSlotDir();
  const slots = opts.slots ?? COUNCIL_SLOTS;
  fs.mkdirSync(dir, { recursive: true });
  for (;;) {
    if (signal.aborted) throw new Error('aborted while waiting for a council slot');
    const f = tryTake(dir, slots);
    if (f) {
      let released = false;
      return () => {
        if (released) return;
        released = true;
        fs.rmSync(f, { force: true });
      };
    }
    await new Promise<void>((resolve) => {
      const t = setTimeout(done, SLOT_POLL_MS);
      function done(): void {
        clearTimeout(t);
        signal.removeEventListener('abort', done);
        resolve();
      }
      signal.addEventListener('abort', done, { once: true });
    });
  }
}
