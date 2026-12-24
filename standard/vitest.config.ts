import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));
const packages = fileURLToPath(new URL('./packages', import.meta.url)).replace(/\\/g, '/');

// Caches go to the repo-root node_modules (git-ignored) instead of a `standard/node_modules` that
// git would see as untracked. Revisit when the Standard is installed on its own.
const hostModules = fileURLToPath(new URL('../node_modules/', import.meta.url));

export default defineConfig({
  root,
  cacheDir: `${hostModules}.vite/pof-standard`,
  resolve: {
    // One wildcard alias: `@pof-std/<name>` -> `packages/<name>/src/index.ts`. A new package needs no edit here.
    // Deep aliases, before the wildcard: `@pof-std/engine-motion/previewNode`, and `@pof-std/story-engine/<module>` -> `packages/story-engine/src/<module>.ts` (Gravitone's deep-import style).
    alias: [
      { find: /^@pof-std\/story-engine\/(.+)$/, replacement: `${packages}/story-engine/src/$1.ts` },
      // engine-motion's Node-only capsule preview, which its browser-safe index does not export (it uses engine-cook).
      { find: /^@pof-std\/engine-motion\/previewNode$/, replacement: `${packages}/engine-motion/src/previewNode.ts` },
      { find: /^@pof-std\/([a-z0-9-]+)$/, replacement: `${packages}/$1/src/index.ts` },
    ],
  },
  test: {
    include: ['packages/*/test/**/*.test.{ts,tsx}', 'test/**/*.test.ts'],
    // Packages that need a DOM opt in per file with `// @vitest-environment jsdom`.
    environment: 'node',
    // Headless-browser files in the gate compete for the CPU with everything else, and vitest's 5 s default turned
    // that load into failures of unrelated tests. A test that needs longer still says so itself.
    testTimeout: 20_000,
    // Closing a headless browser on a busy machine takes longer than the 10 s default for a hook.
    hookTimeout: 60_000,
    // Everything a test makes in TEMP goes with the run (the app's own run folder).
    globalSetup: [fileURLToPath(new URL('../src/__tests__/helpers/run-folder.ts', import.meta.url))],
    fsModuleCachePath: `${hostModules}.vitest-cache/pof-standard`,
  },
});
