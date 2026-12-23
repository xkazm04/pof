---
neverSweep:
  - zelda-learning-loop
  - agent-asset-scripts
  - marketplace-desk-crate
  - marketplace-shelf-site
  - standard-contracts-start
  - standard-story-engine
  - standard-story-player
  - standard-engine-2d
  - standard-starters-action
  - standard-starters-story
  - standard-motion-character
  - standard-render3d-stream
  - standard-executors
  - standard-trial-cook
gates:
  - npm run typecheck
  - npm run lint
  - npm test
  - cd tools/pof-mcp && npm run build && npm test
---

# scan-sweep: project overlay (Poof)

**A sweep here serves the Floor Plan**: the picture of a game that a person manages from. The owner's direction and the features to
build are in [floor-first-scope.md](../../docs/architecture/floor-first-scope.md); read it before the first round.

`context-map.json` was rebuilt around the Floor Plan on 2026-12-23: 25 contexts of the app in five groups, first in map order. The browser
engine and the marketplace are separate subprojects (owner, 2026-12-23): sweep them only when the owner names one with `--one`.
`coverage.mjs` does not read `neverSweep`; skip such a pick yourself and take the next.

## Three lanes

| Strategy | What it works on |
|---|---|
| `--develop` | the features **B1 to B6** of the plan, in that order. They are the approved direction: a part of one is coverage, not a new `direction`. Anything else that is new goes to the owner |
| `--stabilize` | the groups **Floor Plan** and **Game Facts & Agents** first, then Owner Pages, then Foundation |
| **one round in five** | opens a **real game** in the running app at 1440 and 390 px instead of reading files: start page, plan, a room, a record, the Hall, each owner page. Only look: never send, cast, export or approve in a real game |

Do not propose what Poof stopped doing: driving an engine or Blender, generating assets, writing a game's code, grading pipeline steps.

## What a round is measured by

Commits and closed findings say little. Take these before and after, from a registered game (`node scripts/floor/owner-measure.mjs <game>`
against a running Poof), and put them in the round's report:

1. rooms that show at least one fact, and how many of those facts carry proof;
2. decisions waiting for the owner, and how many of them can be answered on the spot;
3. pages of the Floor Plan that answer with an error or with nothing.

Then in the browser: clicks from a question in the Hall to its answer.

## Gates

`npm run validate` runs all of it. By hand: typecheck, lint, tests, and `tools/pof-mcp` (its tests need `npm run build` first).
Run `src/__tests__/infra` after every merge: the guards that read the whole source are there. A change on a page is also looked at in the browser.

## Skill improvement log

Notes that spoke only of removed parts left with them on 2026-12-23 (git keeps them).

- 2026-09-01 — **`tools/pof-mcp` cannot be gated from a fresh worktree.** It is a
  separate npm package (own `node_modules`, own `tsc`, `node --test dist/*.test.js`),
  it is outside `vitest.config.ts`'s include globs so `npm run validate` never
  touches it, and the root install does not provide its dependencies. Junction the
  main checkout's `tools/pof-mcp/node_modules` into the worktree to run
  `npm run build && npm test` there. Until that is done, any finding whose fix
  lands there is veto 3 — say so rather than committing an unverified change.
  *(Found independently by both rounds.)*
- 2026-09-01 — **Read `.ai/applied.jsonl` during §2, not at write-up.** It is this
  repo's record of registry techniques already experimented with, with measured
  before/after figures and an explicit `next_change` field naming what is still
  owed. The 2026-08-30 `verifier-coverage-review-agenda` row had already measured
  the visual gate returning 0 verdicts in 77/77 deciding iterations and had
  written down the exact remedy; a round that reads it first reports owed work as
  owed and inherits a Before figure instead of re-deriving one.
- 2026-11-08 — **`vitest --changed` per wave misses repo-wide source-scan guards.** Across 29 waves it stayed green while `no-sub-budget-test-timeouts` (8 new timeouts), a raw source scan (a comment matched it) and a pof-mcp parity test went red; only the closing full suite and `tools/pof-mcp` gate saw them. Run `src/__tests__/infra` and the pof-mcp gate at every integration.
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
