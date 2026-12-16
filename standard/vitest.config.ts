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
    // One deep alias: `@pof-std/story-engine/<module>` -> `packages/story-engine/src/<module>.ts` (Gravitone's deep-import style).
    alias: [
      { find: /^@pof-std\/story-engine\/(.+)$/, replacement: `${packages}/story-engine/src/$1.ts` },
      { find: /^@pof-std\/([a-z0-9-]+)$/, replacement: `${packages}/$1/src/index.ts` },
    ],
  },
  test: {
    include: ['packages/*/test/**/*.test.{ts,tsx}', 'test/**/*.test.ts'],
    // Packages that need a DOM opt in per file with `// @vitest-environment jsdom`.
    environment: 'node',
    fsModuleCachePath: `${hostModules}.vitest-cache/pof-standard`,
  },
});
