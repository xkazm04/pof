#!/usr/bin/env node
/**
 * Rewrites the kernel's decoder fixtures, `tests/fixtures/`, from `fixturesBuild.mjs` (the TypeScript encoders of
 * `@pof-std/engine-render3d`). Run it from anywhere with `node standard/kernels/poof-kernel/tests/fixtures.mjs` (Node
 * strips the TypeScript types) after a change to a boundary encoder; `kernelFixtures.test.ts` fails until then.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './fixturesBuild.mjs';

const OUT = fileURLToPath(new URL('./fixtures/', import.meta.url));
const files = build();
rmSync(OUT, { recursive: true, force: true });
for (const [name, bytes] of Object.entries(files)) {
  mkdirSync(dirname(`${OUT}${name}`), { recursive: true });
  writeFileSync(`${OUT}${name}`, bytes);
}
process.stdout.write(`fixtures: ${Object.keys(files).length} files -> ${OUT}\n`);
