# How the test suite is set up

Sources of truth: `vitest.config.ts`, `vitest.worker-env.ts`, `vitest.global-setup.ts`, `.gitattributes`. Tests live in `src/__tests__/` and
mirror the source path. One file: `npx vitest run <path>`.

## Node by default, a DOM where it is needed

`vitest.config.ts` has two projects: `node` runs every `*.test.ts`, `dom` runs every `*.test.tsx` in jsdom. A plain
`.ts` test that needs `window`, `document` or `localStorage` starts with `// @vitest-environment jsdom`. Setting jsdom up costs
more than most library tests take to run. A test that fails with `window is not defined` needs that first line, not a mock.

`dom` also loads `src/__tests__/setup.dom.ts`: `waitFor` and `findBy*` wait 30 s there instead of 1 s, because a lazily
loaded view can take that long under the full suite. Do not pass a shorter `timeout` to them.

## 1. One SQLite file per test worker

`src/lib/db.ts` opens `POF_DB_PATH`, else the owner's real `~/.pof/pof.db`. Two things keep the suite away from the real one:

- `test.env.POF_DB_PATH` in the config points every run at a throwaway file, before a worker loads any module.
- `vitest.worker-env.ts` is the first setup file and gives each worker its own file (`pof-test-<pid>-w<pool>.db`), so parallel
  workers neither wait for each other's lock nor read each other's rows. A test with its own `vi.hoisted` path keeps it.

`src/__tests__/lib/db-containment.test.ts` proves that a write lands in the throwaway file and not in the real one.

- Files that run in the same worker share its database. Do not count on an empty one unless the test resets it.
- Never point a test at `~/.pof/pof.db`, directly or through `POF_DB_PATH`.

## 2. A 60 s budget for tests and hooks

`testTimeout` and `hookTimeout` are 60 s. The 5 s default failed slow but correct tests only when the whole suite ran, and
60 s still fails a real hang inside a minute.

- Never set a shorter timeout on a suite or a test (`describe`/`it`/`test` options, a trailing number, `vi.setConfig`): it overrides
  the budget and passes on an idle computer only. `src/__tests__/infra/no-sub-budget-test-timeouts.test.ts` fails on a new one.
- When a test's own timeout is the thing under test, add it to that guard's `ALLOWLIST` with a reason.
- How long `findBy*` and `waitFor` poll, and a `timeout` option of the code under test, are other matters; the guard does not read them.

## 3. Snapshots stay LF

vitest writes snapshots with LF and rewrites a `.snap` that has other line ends, so a Windows checkout got dirty from a test run.
`.gitattributes` holds `*.snap text eol=lf`. Keep it.

## 4. What a test leaves in the temp folder

Every run has a temp folder of its own, `pof-vitest/run-<pid>/`. A test gets it from `os.tmpdir()`, and so does every program it starts. The
run deletes it at its end, so a test may make folders there and leave them. The folder of a killed run goes a day later. Always ask
`os.tmpdir()`; a path written out by hand stays behind.

A database a test names itself has the process id **and** the start time in its name (`${process.pid}-${started}`, with
`const started = Date.now()` first in `vi.hoisted`): files of one worker share the folder, and a second file of the same name would read the
first one's rows. `src/__tests__/infra/throwaway-db-names.test.ts` fails on a new one without it. `vitest.global-setup.ts` also deletes
`pof-test-*.db` files older than 30 minutes that earlier versions left in the temp folder itself.

## 5. The tests of one change

`npm run check:scoped` checks what is not committed yet: types of the whole project, lint of the changed files, every test that imports a
changed file however far away, and every test that names a changed file or lists source files by itself (`readdirSync`, `globSync`,
`git ls-files`), since no import leads to those. From a third of the suite on it runs all of it. It prints failures and totals only. Run it before a commit; it
sees nothing after one.

## 6. Measuring how fast it is

`scripts/perf/` measures a production build of a throwaway Poof; the scripts that write refuse port 3001. `seed.mjs` fills it, `server.mjs`
times the reads, `browser.mjs` the pages, `open-page.mjs` what an open page costs the server, `bundle.mjs` the JavaScript a page loads,
`agent-cost.mjs` what an agent has to read. How to start them and which numbers a scan stores: [the lens-scan overlay](../../.claude/lens-scan/config.md).
Compare times only on a quiet computer; sizes and counts repeat on any.

## 7. Working in a git worktree

`git worktree add .claude/worktrees/<name> -b <branch>`, then work and test in that folder. It needs no `node_modules`: Node finds the packages
in the main checkout around it, so make it there and nowhere else, and never link or copy a `node_modules` into it. These start in it with no
settings: `npm run typecheck`, `lint`, `test`, `build`, `dev`, `check:scoped`, `check:standard`. `scripts/tool-path.mjs` finds the tools and the
main checkout; `next.config.ts` lets Turbopack read the packages there, and `vitest.config.ts` points the tests at the game beside the main
checkout. A new script of `package.json` calls a tool by its name or through `tool-path.mjs`, never as `node_modules/...` (a test holds that).
`check:marketplace` and `check:agents` need `npm ci` in their own folders first.

## 8. Looking at a change in the app

`npm run try -- start` starts a throwaway Poof from the checkout you are in: a free port, a database in the temp folder, a made-up game with real
pictures. It prints one line of JSON and stays up; an edit shows at once. `--seed large` fills 1,350 records, `--root <game>` reads a real game's
folder instead, `--build` serves a production build for the scripts of section 6. `npm run try -- stop` ends what this checkout started and
deletes it. Next runs one dev server in a checkout, so a second `start` names the first.

`npm run look -- <place>` opens one page of the newest one and prints where the picture is, what is wrong (script and console errors, failed
requests, text wider than the screen, accessibility faults) and the words. `--click "<name>"` presses something first, `--phone` is 390 px wide.
It stops every request that writes unless you add `--write`, since a button of a throwaway Poof starts a real Claude session like any other.
`node scripts/floor/walk.mjs <game> --url <url>` walks every page the same way.
