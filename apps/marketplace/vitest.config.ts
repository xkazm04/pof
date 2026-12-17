import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));
const src = fileURLToPath(new URL('./src', import.meta.url)).replace(/\\/g, '/');

// Caches go to the repo-root node_modules (git-ignored), the same way standard/ does it, so the app
// never grows a node_modules of its own that git would see as untracked.
const hostModules = fileURLToPath(new URL('../../node_modules/', import.meta.url));

export default defineConfig({
  root,
  cacheDir: `${hostModules}.vite/poof-marketplace`,
  resolve: {
    alias: [{ find: /^@m\/(.+)$/, replacement: `${src}/$1` }],
  },
  test: {
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    // Builders that test components opt in per file with `// @vitest-environment jsdom`.
    environment: 'node',
    fsModuleCachePath: `${hostModules}.vitest-cache/poof-marketplace`,
  },
});
