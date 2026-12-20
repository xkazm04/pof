#!/usr/bin/env node
/**
 * Rewrites the kernel's decoder fixtures for boundary version 3, `tests/fixtures-v3/`, from `fixturesBuild.mjs` (the
 * TypeScript encoders of `@pof-std/engine-render3d`). Run it from anywhere with
 * `node standard/kernels/poof-kernel/tests/fixtures.mjs` (Node strips the TypeScript types) after a change to a boundary
 * encoder; `kernelFixtures.test.ts` fails until then. `tests/fixtures/` holds the version 2 fixtures the kernel's Rust
 * tests read until the kernel is ported (the phase 3 plan's Task 13); this script leaves them alone.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installResolveHook } from '../../../packages/engine-trial/src/resolveHook.ts';

// The boundary package imports `@pof-std/engine-materials` and `@pof-std/contracts`, which plain Node finds only
// through the Standard's resolver, so it is installed before the builder is loaded.
installResolveHook();
const { build } = await import('./fixturesBuild.mjs');

const OUT = fileURLToPath(new URL('./fixtures-v3/', import.meta.url));
const files = build();
rmSync(OUT, { recursive: true, force: true });
for (const [name, bytes] of Object.entries(files)) {
  mkdirSync(dirname(`${OUT}${name}`), { recursive: true });
  writeFileSync(`${OUT}${name}`, bytes);
}
process.stdout.write(`fixtures: ${Object.keys(files).length} files -> ${OUT}\n`);
