---
product: "Poof"
stack: "a Next.js 16 + React 19 + TypeScript + Tailwind 4 + Zustand 5 app (SQLite at ~/.pof/pof.db via better-sqlite3) that shows the owner the state of the games they make with AI agents and takes their decisions (the Floor Plan)"
vault: ["C:/Users/kazda/Documents/Obsidian/pof"]
vault_subdir: Perfect
base_branch: master
wave_size: 3
lot_caps: {}
pool_target: 10
round_shape: pool
cooldown_rounds: 2
commit_format: "feat(<context>): <title>"
context_map: context-map.json
active_runs_ledger: ""
locale_count: 1
---

# perfect overlay - pof

This repo hosts **parallel sessions**: `git status` shows foreign WIP files; never sweep them into your
commits. Builders share one harness scratchpad.

## Gates
- always: `npm run validate` (typecheck + lint + vitest)
- `npm run validate` also runs `standard/`, the marketplace and `tools/pof-mcp`; a lot inside the app may gate on typecheck, lint and
  vitest, the Director runs the whole at quiescence
- slow: none
- builder: `npx tsc --noEmit` | `npm run lint` (no new warnings in files you touched) | targeted
  `npx vitest run <files>`; then drive the actual flow on the dev server (port **3001**, NOT 3000) and
  report what you COULD NOT verify honestly.

## Class B
- barrel `index.ts` exports
- `src/lib/floor/read/l2/index.ts` and `src/lib/floor/read/hall/index.ts` (which reader answers for which kind)
- `docs/README.md` doc map

## Class C
- the git index
- `context-map.json`
- `tools/pof-mcp/TOOLS-REFERENCE.md` and any other generated file
- PoF has **no locale codegen and no ts-rs bindings** - the locale-conflict machinery other projects
  need does not apply here; say so in briefs rather than importing it. Builders report what they need;
  the Director applies it once at quiescence.

## Repo law
Authority: `.claude/CLAUDE.md` (read it first), then `docs/architecture/floor-first-scope.md`: what Poof does, what it no longer
does, and the features to build.
- Imports via `@/` alias, never relative `../../`. No raw `console.*` - use `logger` from
  `@/lib/logger` (console.error allowed). No hardcoded hex colors - `@/lib/chart-colors` or CSS
  variables. Timing constants from `UI_TIMEOUTS` in `@/lib/constants.ts`.
- API routes return the `{ success, data|error }` envelope via `apiSuccess`/`apiError`
  (`@/lib/api-utils`); client calls use `apiFetch`/`tryApiFetch` with RELATIVE urls. Fallible ops use
  `Result<T,E>` from `@/types/result.ts`.
- REUSE before building: the parts of the Floor Plan (`src/components/floor/{shell,md,media,provenance}`), of the owner pages
  (`src/components/workroom`) and the shared ones (`src/components/ui`). Never hand-roll a dialog, tooltip or tag.
- Data a page shows goes through a reader in `src/lib/floor/read`, which says who stated a fact and what proves it. A missing fact is
  absent with its reason, never zero.
- Zustand v5: never persist transient state.
- Tests in `src/__tests__/` (vitest, jsdom): NO jest-dom matchers (assert plain DOM), add your own
  `afterEach(cleanup)`, mock react-window if virtualized, assert inline colors via rgb not hex. Never
  put a measurement harness or temp script under `src/__tests__/` - the gate executes it.
- Structural changes update the matching `docs/architecture/*` file in the SAME
  commit (CLAUDE.md law) - plus `docs/README.md`'s doc map if a doc is added or removed.
- Review conventions (Director): `@/` imports, `logger` not console, no hex colors, `UI_TIMEOUTS`,
  `Result<T,E>`, API envelope, a route guard on every writing route, new files under 200 lines.
- Out-of-scope walls: none beyond CLAUDE.md. Push only when the user says so.

## Context sources
- `context-map.json` was rebuilt by hand around the Floor Plan on 2026-12-23 (`"generator": "floor-first-rebuild"`). A later scan of the
  Personas app may write it again: print `generator`, `generated_at`, `stats` at Phase 0 and compare against `git log -1`.
- Use the map for the QUEUE; use the **local app DB's `dev_contexts` names** for anything the app
  anchors to (outbox `context`). `.personas/contexts.txt`, `.claude/codebase-context.md` and the local
  app DB can all disagree with the map - shape is not provenance.

## Smoke
- Dev server: port **3001** (`:3000` is Vibeman, not PoF). Verify a new-code marker first - never
  trust a stale port.
- Primary diagnostic: what Poof answers about a game, `GET /api/games/<id>/floor/...` and `/api/games/<id>/status`, beside the files in the game's folder.
- Record verified / not-driven / fixes in `sessions/<date>-smoke`; run after every ~2 waves.

## Opportunity arcs
- The features B1 to B6 of `docs/architecture/floor-first-scope.md`, in that order. Then what a real game shows on the Floor Plan and what it cannot.
- Engine-depth contexts (most directions architecture-level): `floor-read-core`, `floor-record-readers`, `game-facts`, `thoughts`.

## Vetoes
- The MEMORY.md campaign ledger is dense: shipped programs, "honest ceiling" verdicts, retired
  subsystems - many "obvious" ideas are already DONE. Check before proposing.

## User taste
- Accepts **outcome-value work** (features / optimizations with a visible payoff); rejects **cosmetic
  churn**. Pre-filter the slate and say so.
- The Floor Plan is the product: a direction ends in something the owner sees or decides there, or in a fact that becomes true or proven.
- **Design for the real size**: a game has realistically 200 and more quests (owner, 2026-12-24, rejecting three Story map prototypes shown with 13 scenes). Show and test a story, quest or record design with at
  least 240 entries, and well above; orientation at that size is judged first.

## Skill improvement log
- (migrate the existing entries from `$VAULT/Perfect/config.md` on the first 2.3 run, then append here)
- 2026-09-04 (wave 26): **The vault drifted for 16 days without anyone noticing** — wave 25 wrapped into fleet-memory but not into the vault, so Phase 0 read a pool that overstated by 4 and would have re-dispatched a shipped direction (mcp-feature-matrix-scope, named "the first thing wave 25 should take"). Add to Phase 0: `git log --since=<Perfect.md updated>` and grep every `status: accepted` direction's signature symbol before trusting the pool. Cost: ~10 minutes of reconciliation, zero re-builds.
- 2026-09-04: **Builders each spent the session's fleet-memory quota.** All three lots appended 2 lines + pruned (the file sits at the 200 cap), so the Director had none left and one lot's pruning could have removed a sibling's fresh line. Next round's brief: "fleet-memory is Director-only in a wave; report your one-line DELIVERED in the final report."
- 2026-09-04: **The overlay's "port 3001 = PoF" was false** (Gravitone held it) and `npm run validate` was OOM-killed mid-lint (722 MB free of 64 GB from foreign python/WSL processes). Run the gate in stages (typecheck → lint → `vitest run --maxWorkers=3`) when memory is tight; the e2e walker needs `PLAYWRIGHT_PORT=<free>`.
- 2026-09-04: Zero redos, zero DECISION NEEDED across 9 directions — briefs that carried Director-re-verified line numbers, the governing registry technique by name, and an explicit "phase-1 slice if it overruns" clause produced full-scope ships (lot B took bp-write-verify to full scope instead of the slice).
- 2026-09-05 (waves 27-29): **Never run a dev-server-backed e2e (the Rule 5 walker) while builders are mid-edit in the same tree.** The wave-28 walker started while wave 29 was building; Next compiled two siblings' half-written files (`browserOnly is not defined`, an AssetForgeView syntax error) and 27 of 64 specs failed on page-ready — pure transient state, 17 minutes lost. vitest survives this (each file imports at its own moment); a live dev server does not. Run the walker ONCE at quiescence, after the last lot reports.
- 2026-09-05 (wave 29): **Two things only the walker can see, and two Director tooling failures.** (1) A `use client` component importing a constant from a lib that imports the UE runner put `node:child_process` in the browser bundle — the root page would not build; tsgo and vitest are blind to bundle boundaries, so the walker is a per-wave gate, not a Rule-5 formality. (2) A builder wrote a literal U+0000 into source and git flagged the file `Bin`; my review greps only `^[+-]` lines, so a `Bin` line must itself be treated as a finding. (3) My gate chains used `cmd | grep … | head` joined with `&&`, so a red test still returned 0 and I committed a broken state once (`b3971949`) — capture the summary line and test for `failed` explicitly. (4) Writing an escape sequence through the bash tool mangled it three ways; a script FILE built with `String.fromCharCode` was the only reliable form.
- 2026-11-07 (round 14, voice room): **The map had drifted 38 -> 147 contexts and the hottest new subsystems (story, voice) were not in it at all.** Steering the round by asking the operator to pick a surface (with heat + DB evidence) cost one question and saved scoring 147 contexts blind. Also: `personas-door contexts refresh` WRITES on its first run and advances its baseline, so a second run reports 0 flagged - capture the first run's output to a file.
- 2026-11-07: **A live-DB read before drafting reshaped the slate** - casting had 78 candidates while the take->prove->export half had 0 takes, so directions aimed at "the first real export must not lie" instead of polishing casting. The sqlite `file:` URI needs a Windows path (`C:/Users/...`) from Git Bash, not `/c/...`.
- 2026-11-07: **One hot file (`lineQueue.ts` staleness) forced serial waves** for all 4 directions; a single 3-direction lot + one follow-up lot shipped 4/4 with 0 redo in ~30 min of builder time - the "wave of one" was the right call, not a failure. Scout line numbers were wrong across the board (files had been compacted) while every symbol-level claim held: anchor briefs on symbols.
- 2026-11-07: No Chrome extension -> the render half of the wave is visually unverified; the API-level probe against the operator's running :3001 server (new field present, values match a hand count) is the honest substitute, recorded as smoke OWED.
- 2026-12-17 (marketplace-front round 1): **a first-timer copy direction must carry the owner's own product words as protected terms.** The brief invited replacing insider words; the builder turned the owner's "modules" (from "blueprint canvas and system of modules") into "stages". Name the owner's vocabulary in the brief as untouchable.
- 2026-12-17: **a readability CSS change must be shot on every layout family, not only the sizes it targeted.** The title halo for 1280/1366 turned the phone (?stay=1, tall layout) development titles into blobs; only the Director's ?stay=1 sheet caught it.
- 2026-12-17 (marketplace-front round 2): **a prefetch direction must measure first-screen bytes with NO interaction on every route, not only turn speed.** Viewport prefetch passed the builder's turn-time criteria and silently pulled the linked pages' artwork (+675 KB home at 1366); only the Director's per-route probe caught it. Intent prefetch kept the speed without the bytes.
- 2026-12-17: **a type-floor raise needs a sibling-overlap check, not only overflow and font size.** Raising nav labels 12 -> 13 px left three links touching (gap 0) with no overflow at all; add a min-gap-between-siblings measure to the visual probe for chrome rows (masthead, tabs, rails).
- 2026-12-25 (waves 1-22, 24 app contexts, 89 shipped, 5 rejected): **friction: 28 distinct causes, 44 reports, 12 causes seen twice or more, 6 fixed.** The largest open ones: a sibling lot's half-written files fail your check, and `check:agents` stays red until the generated tools reference is made again (the Director makes it at the end of a wave).
- 2026-12-25: **the browser found what every gate passed**: a page that took a module with `node:fs`, a header cut on a phone, a stepped CSS animation that never reached its last step, one false zero. Look at 1440 and 390 with forced faults, a stopped server and a slow one, and with writes held back.
- 2026-12-25: **show a redesign at the real size.** Three Story map prototypes with 13 scenes were rejected (200 and more quests); the round with 240 was decided in one answer.
- 2026-12-25: **never pipe a check before `&&`**: `check | tail && git commit` committed on a red. Write the output to a file and test the exit code. Builders run `npm run check:scoped` before each commit; there are no commit hooks here that would catch it.
- 2026-12-25 (waves 23-25, 19 shipped, 1 dropped because a parallel session had built it): **a button was put on the panel of the wrong page, and the reader's test was green**; only the browser showed it was not there. Before adding to a page, find the component that draws this kind of record, and test that component. Friction: 6 builders reported, 6 distinct causes, 3 seen twice or more, none fixed; the largest is the scoped check taking 4 to 9 minutes on widely used files while other builders work.
