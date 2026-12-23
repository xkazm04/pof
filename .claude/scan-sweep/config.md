# scan-sweep — project overlay (pof)

No key overrides. The skill's defaults are correct for this repo:
`context-map.json` at the root (grouped, 38 contexts), outbox
`.personas/memory-outbox.jsonl`, `.personas/backlog-digest.json`, depth 5 / 10,
no `neverSweep`.

Gates are detected from `package.json` (there is no `.claude/conventions.json`):
`npm run typecheck` (TypeScript 7 `tsc`), `npm run lint` (eslint), `npm test` (vitest),
composed as `npm run validate` — plus `tools/pof-mcp` (`npm run build && npm test`),
which `validate` does NOT cover.

## Skill improvement log

Two rounds ran over `harness-autonomy` on 2026-09-01 (one per model). Both logs
are kept; where they found the same thing independently, that is the strongest
signal in the file.

- 2026-09-01 — **A fresh worktree cannot typecheck until the generated pipeline
  registry exists.** `npm run typecheck` fails with ~20 `TS2882 Cannot find module
  '@/lib/catalog/pipelines/registry.generated'` errors, which look like real
  breakage in unrelated contexts. The file is gitignored and produced by the
  `prepare`/`predev`/`prebuild` hooks; a worktree created with `git worktree add`
  runs none of them. Run `node scripts/gen-pipeline-registry.mjs` once before
  treating any typecheck result as a verdict. *(Found independently by both rounds.)*
- 2026-09-01 — **`tools/pof-mcp` cannot be gated from a fresh worktree.** It is a
  separate npm package (own `node_modules`, own `tsc`, `node --test dist/*.test.js`),
  it is outside `vitest.config.ts`'s include globs so `npm run validate` never
  touches it, and the root install does not provide its dependencies. Junction the
  main checkout's `tools/pof-mcp/node_modules` into the worktree to run
  `npm run build && npm test` there. Until that is done, any finding whose fix
  lands there is veto 3 — say so rather than committing an unverified change.
  *(Found independently by both rounds.)*
- 2026-09-01 — **The whole-tree test baseline is red before you touch anything,
  and the red is timeouts.** Two full runs on an unmodified tree returned 9 and 2
  failures respectively, all in `src/__tests__/components/layout-lab/*` and
  `src/__tests__/components/visual-gen/*`, all "Test timed out in 5000ms" on a
  ~330s suite. Take the baseline before the first edit and compare failing PATHS,
  not counts. A full run also rewrites four `__snapshots__` files as a side
  effect — `git checkout --` them before staging, or they ride along.
- 2026-09-01 — **Read `.ai/applied.jsonl` during §2, not at write-up.** It is this
  repo's record of registry techniques already experimented with, with measured
  before/after figures and an explicit `next_change` field naming what is still
  owed. The 2026-08-30 `verifier-coverage-review-agenda` row had already measured
  the visual gate returning 0 verdicts in 77/77 deciding iterations and had
  written down the exact remedy; a round that reads it first reports owed work as
  owed and inherits a Before figure instead of re-deriving one.
- 2026-09-01 — Source files under `src/lib/harness` and `src/app/api/harness` are
  CRLF on disk while new test files land LF; any scripted edit must normalize EOL
  or its anchors miss silently, and `git diff --stat --ignore-all-space` must match
  the plain stat before staging.
- 2026-09-01 — The registry-map join for `harness-autonomy` is a homonym band
  (test-harness/eval-harness at 390-410); read `game-production/unattended-build-loop`
  and `software-engineering/mcp-tools` as the governing subjects until the join is
  pinned.
- 2026-09-27 — **`--challenge` with 4 builders in one checkout: layout-lab component tests
  time out under the concurrent full-suite load** (`viewTransition`, `LayoutLab`, `chrome`,
  `statusChips` at the 5 s default). `viewTransition` takes 3.3-3.5 s alone at both the base and
  the head of the run, so a "NEW" failure there is load, not the change. Time the file alone at
  base and at head in a throwaway worktree (junction `node_modules`, run
  `node scripts/gen-pipeline-registry.mjs`, and `rmdir` the junction BEFORE `git worktree remove`)
  instead of classifying it by hand. Also: every builder merged test+build into one commit because
  a red test-only commit would break the tree's suite; that is the norm here, not a deviation.
- 2026-11-08 — **`vitest --changed` per wave misses repo-wide source-scan guards.** Across 29 waves it stayed green while `no-sub-budget-test-timeouts` (8 new timeouts), `ue-damage-execution` (a comment matching a raw scan) and pof-mcp's harness parity test went red; only the closing full suite and `tools/pof-mcp` gate saw them. Run `src/__tests__/infra` and the pof-mcp gate at every integration.
- 2026-11-08 — **A shared checkout's `.git/index.lock` makes pathspec commits fail silently** when output is discarded, and the next commit can sweep the staged files (seen 3 times). Round agents must assert the commit's exit code and read `git show --stat HEAD`; ban `--amend` outright, since HEAD may be a sibling's by then.
- 2026-11-08 — **`~/.claude/skills/scan-sweep` is a stale personal copy (4.7.0) that shadows the registry's linked 4.13.0**, so the night loop's `approvals.mjs` had no spool and reported the hand-off as impossible. Run scripts from `ai-registry/skills/scan-sweep/` until that copy is removed. `personas-door ideas file --dry-run` validates cards with the app down.
- 2026-12-23 — **Look at the screens, not only the code.** Rounds that opened the app at 1440 and 390 px (owner-journey, starters-eyes, story-phone, floor-phone) found faults no reader of the same files had named: lost drafts, a notice over its own text, a panel unreadable since an earlier fix of the same night. Give one round in five the app instead of a file list.
- 2026-12-23 — **A fix can break a neighbour that keeps its own ground.** 850d74bac set the light inks on the whole cockpit and made the dark Bridge Doctor panel unreadable. After a change to an inherited colour, run axe on every panel that opens inside that scope.
- 2026-12-23 — **Before you take a guard out to see a test go red, stub what the guard holds back.** A red check with the start guard removed launched a real Claude session. The effect must be impossible in the test, not only refused by the code under test.
- 2026-12-23 — **Never redirect LOCALAPPDATA (or HOME) around a launcher.** The Windows Python launcher answered with a download and re-pointed shortcuts and registry entries at the temp folder. Fake the binary on PATH instead.
- 2026-12-23 — **Search DECISION lines for the page before you hand out a layout card.** `/story` and `/status` were frozen for their redesign (2026-12-19); the director gave out a phone layout for `/story` and saw the line only in the reply.
- 2026-12-23 — **The computer goes to standby when nobody touches it,** and a gate that ran across it ends with code 1 and 0 failed tests. Look for a gap in the end times and Kernel-Power 506/507 in the System log before you look for a defect, then repeat the part.
- 2026-12-23 — **Test a wait against a loaded machine.** Limits of a second or two in tests were red in full gates and green alone. Count frames or events, or set one long wait at the top of the suite. The browser walker needs the machine to itself: 30 s a test is not enough at 100 % load.
- 2026-12-23 — **Count from the first commit of the night.** The figure told to the owner was 300 too low, because the base was the commit of a later ledger helper.
