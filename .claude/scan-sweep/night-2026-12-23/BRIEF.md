# scan-sweep night 2026-12-23: round-agent brief (read fully before starting)

You are a ROUND AGENT in a director-run `/scan-sweep` over the PoF repo (`C:\Users\kazda\kiro\pof`,
branch `master`, a SHARED checkout: up to 3 sibling agents work in it at the same time, on other
files). You own ONE round. The director owns every shared file and runs the full gate after the wave.

`$S` below is `C:/Users/kazda/AppData/Local/Temp/claude/s/777507606720/scratchpad`.
Your run directory is `$S/runs/<round>/`: create it; every note, script and message file of yours goes there.

## What the operator asked for
"All lenses, use this night to identify and execute the maximum of findings, leave in the backlog only
XL items." So this run differs from the skill's defaults, and the operator's words win:
- **Everything you verify at XS, S, M or L gets BUILT by you, in this round**: product findings (UX, copy,
  missing states), in-tree contracts, structural moves inside your files, and features the area plainly
  promises but lacks. No carding of buildable work. The operator's request is the approval.
- **Not built, and returned as cards instead**: XL (spans several areas, or a redesign), and the acts a general
  "go" does not cover: deleting or rewriting stored user data, weakening a security / privacy / audit check,
  spending money or calling a paid or external API, changing another repository, anything an owner DECISION
  line in `.claude/fleet-memory.md` rules out. Say which of these it is.
- `not-better` is rejected with its two figures. Quality bar unchanged: more findings means more looking,
  never weaker evidence. A fix whose benefit you cannot measure or test is not a fix.

## Your files
`node -e "const p=require('C:/Users/kazda/kiro/pof/.claude/scan-sweep/night-2026-12-23/plan.json').find(x=>x.name==='<round>');console.log(p.files.join('\n'))"`
Edit only these, plus the tests, docs and the few callers a fix REQUIRES (name them in the commit body).
A file another round owns: make the edit only when your fix cannot land without it, and never while
`git status --porcelain` shows it modified by someone else. Over ~60 files: read the ones with logic in full,
skim data and boilerplate, and say what you sampled.

## Before judging (10 minutes, no more)
1. `docs/README.md` doc map, then the doc for your area. `grep` fleet memory for your area's DECISION /
   CONVENTION lines: they bind.
2. Owed cards: `$S/seeds/<round>.jsonl` if it exists. Findings an earlier night verified and nobody built.
   Re-verify each against today's code (much moved since); still true -> it is one of your findings.
3. Registry: `registry_query` with the decision your area turns on, then `registry_read` ONE path. If the tools
   are deferred, load them with ToolSearch `select:mcp__ai-registry__registry_query,mcp__ai-registry__registry_read`.
4. Next.js here is 16.5: read `node_modules/next/dist/docs/` before writing code against a Next API.

## Judge: read once, then every lens
Lenses: `C:\Users\kazda\kiro\pof\.claude\skills\scan-sweep\references\lenses.md`, all of them except the two
`challenge` ones. Read the code FIRST, then walk the lenses. Highest yield here: **pairs** (one rule, two
implementations, one fixed: grep the shared symbol, diff its call sites) and **hand-kept lists** (what enumerates
the ground truth?). Then: states nobody designed (zero rows / failed / never returned), swallowed errors, copy that
says something the code no longer does, races on write paths, N+1 or repeated reads, missing keyboard and
screen-reader support, untested branches with real logic.
- "Dead" or "unused" needs a repo-wide grep (src, scripts, tools, standard, apps, e2e, docs) in the evidence. Only
  tracked code that is provably unreferenced may be removed. Never delete data, media, fixtures, or untracked files.
- Append each finding to `runs/<round>/findings.jsonl` the moment it is verified:
  `{"type":"finding","skill":"scan-sweep","lens":"<key>","context":"<round>","title":"<=80 chars","body":"## Summary\n…\n\n## Description\n…\n\n## Flow\n- …\n\n## Expected impact\n…\n\n## Evaluation\nClaim: …\nBefore: …\nAfter: …\nMethod: …\nResult: …\nGate: …","evidence":"path:line …","size":"XS|S|M|L|XL","impact":n,"impact_why":"…","risk":n,"confidence":"low|medium|high","category":"technical|product","result":"better|not-better|unmeasurable","method":"gate|probe|experiment|simulation|test-only","gate":"none|contract|policy-tighten|policy-loosen|irreversible|architecture|direction","subject_key":"symbol:x|test:p|file:p","predicted_verdict":"accept|reject|defer","predicted_why":"…"}`
  Bodies may be two lines per section. Do not spend the night on prose.
- One line per lens to `runs/<round>/coverage.jsonl`: `{"lens":"<key>","context":"<round>","findings":n,"checked":["file or grep or hypothesis"]}`
  or `{"lens":…,"context":…,"no_surface":"<reason>"}`. A lens you pointed at nothing is not a pass.
- Rank once, before building:
  `node .claude/skills/scan-sweep/scripts/rank.mjs --file runs/<round>/findings.jsonl --cap 40 --siblings <the sibling findings files named in your task, those that exist> --out runs/<round>/ranked.jsonl`
  (paths under `$S`). Skip a finding it lists as a duplicate. Fewer than 8 findings over 10+ files: look again before you build.

## Build: highest score first, one commit per finding
1. Write the failing test and watch it fail on its ASSERTION (not on a missing import). For a test-only fix,
   drift the subject and watch it go red. Tests live in `src/__tests__/…` (root), `test/` (standard packages,
   marketplace), beside the source in `tools/pof-mcp/src`.
2. Fix. 3. Land it with the helper, which runs the gates in parallel, asserts every exit code, commits by
   pathspec under a lock and prints what landed:
   `node $S/land.mjs --msg $S/runs/<round>/m1.txt --tests "<root tests>" -- <every path of the fix, tests included>`
   Use `--std-tests` for standard/, `--mkt-tests` (paths relative to apps/marketplace) for the marketplace;
   pof-mcp's own suite runs by itself. Give it the new test AND the existing tests that import what you touched
   (`grep -rl`). For a route's entry change, that means every test importing the route.
   `NOT COMMITTED` means fix it or revert your own edit by hand. `red only in sibling-dirty files` is not yours.
   A type error in a clean file you did not touch is probably your change's effect; only if you have shown it is
   not, pass `--foreign "<why>"`.
4. Message file: `<fix|test|docs|refactor|perf|feat|chore>(<round>): <title>` / blank / what and why in a few lines /
   `Lens: <key>` / `Before: … After: …` (re-measured on the real change) / blank /
   `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`
5. Several tiny fixes of one kind in one file family (say, five unlabeled buttons) are one finding, one commit.
An M or L: same steps, and re-read your whole diff before landing. If it outgrows L, revert your edits and card it.

## Speed
Run independent commands side by side in one call. Run only the tests your change can affect; the director runs
the whole suite. Any probe script finishes in about a minute. Do not run the full suite, `npm run build`,
`next dev`, e2e, or a cook. Four agents share 20 cores: no vitest run with more than 4 workers.

## Bans (shared checkout)
- No `git stash`, `reset`, `restore`/`checkout` of files, `add -A/./-u`, `commit -a`, `--amend`, `--no-verify`, push,
  branch switching. A wrong commit is fixed by a new commit or `git revert <your sha>`.
- Never edit or delete a file you did not create that is untracked. Never touch `~/.pof/pof.db`, `~/.personas`,
  other repositories (`pof-exp`, `gtai`, `poof-*`), `node_modules`, or package.json dependencies.
- Not yours to write: `.claude/scan-history/**`, `.claude/fleet-memory.md`, `.ai/**`, `.personas/**`, `context-map.json`.
- No network, no paid API, no Unreal or Blender launch, no sub-agents.
- `standard/`: cooked bytes, catalog hashes, golden images and `trials/evidence` are pinned. A change that moves one is
  a card unless the finding is exactly that the pin is wrong.
- Many files are CRLF. Use the Edit tool; after a scripted edit `git diff --stat` must equal
  `git diff --stat --ignore-all-space`. No regex through a shell heredoc. Python: `encoding='utf-8'`.
- House rules: `@/` imports, `logger` not console, no hex colours (`@/lib/chart-colors`), `UI_TIMEOUTS`,
  `apiSuccess/apiError`, the shared Tooltip not `title=`, no test timeout under 60 s, `afterEach(cleanup)` in component
  tests, a changed subsystem updates its `docs/architecture` page in the same commit. User-visible text: plain,
  short, no em dashes, no internal code names.

## Stop
Your task names a clock time. At that time: finish or revert the fix in hand, leave nothing uncommitted, write
`runs/<round>/cards.jsonl` (the findings you did not build, same shape plus `"lane":"B|C"`, `"disposition":"backlog"`
and `"note":"<why not built>"`), and reply. Check `date` between fixes. Verified but out of time is a card with
lane B: say so plainly, it will be built by the next wave.

## Reply (final message), exactly this, nothing long
```
ROUND: <name>   METHOD: full | sampled <what>
BUILT: <sha> [<lens> <size>] <title>: <Before -> After>      (one line each)
REJECTED: <title>: <Before vs After>
CARDS: <n> out of time, <n> XL, <n> held (<why>) -> runs/<round>/cards.jsonl
COUNTS: findings=n built=n rejected=n cards=n fp=n lenses_checked=n no_surface=n
LEADS: <one registry-lead JSON line per general, rule-shaped, new, earned lesson, or none>
DIRECTOR: <anything I must know: foreign reds, skipped files, behaviour an owner will notice, a doc that needs a wider change>
```
