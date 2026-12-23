# ship-loop overlay - pof

Read by `/ship-loop` at the start of every run. Hand-maintained; the loop proposes edits at CPn.
Lifted from the PoF bare-file copy of ship-loop (`.claude/skills/ship-loop.md`, unversioned, PoF-tuned) when the skill moved to the registry lane (2.1.0).

## Stack
Next.js 16 (app router) + React 19 + Zustand 5 + better-sqlite3 (WAL, `~/.pof/pof.db`) + Tailwind 4 + Vitest + an MCP server for agents (`tools/pof-mcp`). A **local, single-user tool**, not a hosted SaaS: no accounts and no billing to certify; dimensions 5 and 6 are pointed at Poof's real value and trust surfaces. `context-map.json` holds 25 contexts of the app; the browser engine (`standard/`) and the marketplace are separate subprojects.

## Cadence
milestone (CP0 options: *milestone* - batch 5-8 items -> full gate -> check in / *autonomous until ship bar* - stop only for product decisions that can't be auto-decided / *per-item* check-ins)

## Ship bar (default answer at CP0)
Options offered: "I manage my own games from the Floor Plan every day" / "shareable dev-tool others could run" / "public product path".

## Gates (ordered - run top to bottom, sequentially; hold each as a ratchet - never let a green dim go red without filing a backlog item)
| step      | command | ratchet | when / notes |
|-----------|---------|---------|--------------|
| typecheck | `npm run typecheck` | 0 errors | |
| lint      | `npm run lint` | 0 **errors** | warnings tracked, not blocking |
| unit      | `npm run test` (vitest run) | 0 failed | |
| build     | `npm run build` | exits 0 | Next prod build - separate and slower than the fast gate |
| tools     | `cd tools/pof-mcp && npm run build && npm test` | 0 failed | |
| browser   | a walk of the Floor Plan with a registered game, 1440 and 390 px | every page answers, no console error | **milestone-gate step**, run at milestone boundaries, not every boot |
Notes: `npm run validate` = typecheck + lint + test (the fast gate). Boot runs the gate first (BOOT -> GATE -> AUDIT).

## Value journeys
(none declared - scorecard alone; dimension 9 via the value-market lens -> `.claude/ship-loop/value-case.md`)

## Dimensions (PoF-adapted)
| # | name | what it means here |
|---|------|--------------------|
| 1 | Build & types | typecheck 0 - build 0 |
| 2 | Functional completeness | every page of the Floor Plan answers for a registered game; the owner can answer everything the Hall asks |
| 3 | Tests | vitest suite green + meaningful coverage of readers, writes and routes |
| 4 | Browser walk | plan, room, record, Hall, owner pages with a real game at 1440 and 390 px |
| 5 | **Truth of the facts** *(replaces Billing/value-capture)* | each fact says who stated it and what proves it; proven needs a file Poof can read; a missing fact is said, never zero; the agent that made a thing does not mark it proven |
| 6 | **Security & secrets** *(replaces Auth/RBAC - no auth surface exists)* | API keys (Leonardo/ElevenLabs/Gemini) never logged/committed; file/script/CLI-spawn paths can't traverse or exec arbitrary input; SQLite/WAL integrity; no secret in prompts or artifacts |
| 7 | UX/UI polish | shared primitives reused (not hand-rolled); a11y floor (WCAG 1.4.1 status not hue-only, 12px text floor, focus-ring); reduced-motion |
| 8 | Ops readiness | CI story; docs in sync with code (`docs/` is source-of-truth per CLAUDE.md); scripts/hooks; scoped-check |
| 9 | Value & market reality | genuinely useful beside an agent that does the work itself? what does the owner see or decide here that they cannot in a terminal? -> `value-case.md` |

## Conventions
- **Shared-tree hygiene:** re-read before edit; targeted `git add` (author your own files or `git add -p`); never `git add -A`; commit **path-scoped and locally only - the user pushes, never push**.
- The `.claude/ship-loop/` state overlay is **gitignored** (untracked scratch) so it never rides along in a shared-tree commit.
- **Docs-in-sync:** per CLAUDE.md, any structural change updates the matching `docs/` file in the same batch - a stale doc after a landed change is a dim-8 finding.
- **Ground-truth for dim 5:** a claim is not "done" until a file or a commit Poof can read confirms it.
- **Impact over label:** rank the backlog by frequency x reachability x cost.
- CLAUDE.md out-of-scope boundaries (anything the user must push, destructive git, external publishing) are never crossable via AFK timeout - explicit consent required.
- Use `context-map.json` to target files; milestone items stay small and reversible.
- UAT depth options at CP0: browser walk only / browser walk + one real thought from idea to review / full character-driven UAT run (if a `/uat` overlay is adopted).
- Milestone-1 cluster options at CP0: build and tests green first - truth of the facts - the features B1 to B6 of `docs/architecture/floor-first-scope.md` - product decisions.

## Lenses (parallel, read-only subagents; scoped: "verdict + top gaps + evidence, do not fix anything, be concise")
- functional -> dim 2 (+ spot-checks 1)
- tests -> dim 3 (+ the browser walk, 4)
- facts-truth -> dim 5 (who said it, what proves it, what Poof reads itself, is it still true)
- security-secrets -> dim 6
- ux -> dim 7
- architecture-ops -> dims 1, 8 (readers and writes, database upgrades, docs-sync, CI)
- value-market -> dim 9 (competitor map + honest moat + production-reality checklist -> `value-case.md`)

## History
- PoF ran the loop from a bare `.claude/skills/ship-loop.md` (not loaded by the harness as a skill; invoked by prompt: "run ship-loop" / "ship-loop boot | gate | audit | milestone | checkpoint | recall"). Its `recall` verb and the one-line flow were folded into the generic skill.
