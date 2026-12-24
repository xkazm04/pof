import { defineConfig } from 'vitest/config';
import fs from 'fs';
import path from 'path';
import { mainCheckout } from './scripts/tool-path.mjs';
import { tempEnv, testDbPath } from './vitest.global-setup';

/** Tests read the game beside the checkout (`../gtai`, `../rtai`). A worktree has nothing beside it, so there they get the game beside the main one. */
const main = mainCheckout(__dirname);
const game = main && ['gtai', 'rtai'].map((d) => path.resolve(main, '..', d)).find((d) => fs.existsSync(d));
const gameEnv: Record<string, string> = game && !process.env.POF_GAME_ROOT_GTAI ? { POF_GAME_ROOT_GTAI: game } : {};

export default defineConfig({
  resolve: {
    alias: [
      // The Standard (`standard/`): `@pof-std/<story-engine or contracts>/<module>` -> its `src/<module>.ts` (deep imports),
      // and `@pof-std/<name>` -> `standard/packages/<name>/src/index.ts`.
      {
        find: /^@pof-std\/(story-engine|contracts)\/(.+)$/,
        replacement: `${path.resolve(__dirname, 'standard/packages').replace(/\\/g, '/')}/$1/src/$2.ts`,
      },
      {
        find: /^@pof-std\/([a-z0-9-]+)$/,
        replacement: `${path.resolve(__dirname, 'standard/packages').replace(/\\/g, '/')}/$1/src/index.ts`,
      },
      { find: '@', replacement: path.resolve(__dirname, 'src') },
    ],
  },
  test: {
    globalSetup: ['vitest.global-setup.ts'],
    // Order matters: the per-worker DB path must be set before anything can import `db.ts`.
    setupFiles: ['vitest.worker-env.ts', 'src/__tests__/setup.ts'],
    // The 5 s default is a laptop-idle number: the full suite runs ~1800 jsdom files on 16
    // workers, where a slow-but-correct test (a synchronous `src/` walk, a first DB
    // bootstrap) needs far more under that load and
    // timed out only there. 60 s still fails a real hang inside a minute. A per-file `timeout`
    // BELOW this overrides it and re-introduces the flake — don't add one under 60 s.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // A simulated browser costs each file more than most of these tests do: of 1,551 plain .ts files, 14 need one
    // (measured 2026-12-23: the other 13,696 tests gave the same result without it, in about half the time). So a .tsx
    // test gets jsdom, and a .ts test runs in Node unless it starts with `// @vitest-environment jsdom`.
    projects: [
      { extends: true, test: { name: 'node', environment: 'node', include: ['src/**/*.test.ts'] } },
      { extends: true, test: { name: 'dom', environment: 'jsdom', include: ['src/**/*.test.tsx'], setupFiles: ['src/__tests__/setup.dom.ts'] } },
    ],
    // THE containment floor: `src/lib/db.ts` reads `POF_DB_PATH || ~/.pof/pof.db`, so a suite
    // that touches SQLite without opting into an override wrote into the operator's real
    // database — and 42% of `pipeline_artifacts` was test residue as a result. `test.env` is
    // applied to each worker before it loads a single module, so no import order can race it
    // (`vitest.worker-env.ts` then narrows this to one file per worker; it is the first
    // `setupFiles` entry, which runs before the test file's imports.)
    // A file with its own `vi.hoisted` override still wins; this is the floor, not a ceiling.
    // `src/__tests__/lib/db-containment.test.ts` proves it holds.
    // `tempEnv`: whatever a test makes in the temp folder goes when the run ends.
    env: { ...tempEnv(), POF_DB_PATH: testDbPath(), ...gameEnv },
  },
});
