/**
 * The kernel's committed decoder fixtures for boundary version 3 (`standard/kernels/poof-kernel/tests/fixtures-v3/`) are
 * what the TypeScript encoders write today. `cargo test` is not in the gate, so without this test a change to PRS3, PWC3
 * or PFR3 would leave the Rust decoders tested against stale bytes. It rebuilds every fixture with `fixturesBuild.mjs`
 * and compares.
 *
 * Ruling R9 of the phase 3 plan: the kernel's Rust decoders are ported to version 3 in Task 13. Until then its Rust
 * tests read `tests/fixtures/`, the version 2 fixtures as phase 2 left them, which this test no longer guards (no
 * encoder writes version 2 any more); Task 13 points the Rust tests at `fixtures-v3/` and removes the old folder.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TESTS = new URL('../../../kernels/poof-kernel/tests/', import.meta.url);
const DIR = fileURLToPath(new URL('fixtures-v3/', TESTS));
const REGENERATE = 'node standard/kernels/poof-kernel/tests/fixtures.mjs';

/** Every committed file under `dir`, by its path relative to it with forward slashes. */
function committed(dir: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? committed(join(dir, e.name), root) : [relative(root, join(dir, e.name)).replace(/\\/g, '/')]);
}

/** Text files may be checked out with CRLF (core.autocrlf); the binaries are compared byte for byte. */
const normalised = (name: string, bytes: Uint8Array): string =>
  name.endsWith('.json') ? new TextDecoder().decode(bytes).replace(/\r\n/g, '\n') : Buffer.from(bytes).toString('hex');

describe('the kernel decoder fixtures', () => {
  it('are exactly what the TypeScript encoders write now', async () => {
    expect(existsSync(DIR)).toBe(true);
    // A computed URL, so the typecheck does not resolve the .mjs (the package compiles no JavaScript).
    const { build } = (await import(/* @vite-ignore */ new URL('fixturesBuild.mjs', TESTS).href)) as { build(): Record<string, Uint8Array> };
    const built = build();
    const stale = (why: string): string => `${why}: the kernel fixtures are stale; regenerate them with ${REGENERATE} and commit them`;
    expect(committed(DIR).sort(), stale('the file set differs')).toEqual(Object.keys(built).sort());
    for (const [name, bytes] of Object.entries(built)) {
      const onDisk = new Uint8Array(readFileSync(join(DIR, name)));
      expect(normalised(name, onDisk) === normalised(name, bytes), stale(`${name} differs`)).toBe(true);
    }
  });
});
