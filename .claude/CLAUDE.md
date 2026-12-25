# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Poof (the package is still named `pof`) is a local Next.js 16 app that shows a person the state of the games they make with AI
agents, in any engine, and takes their decisions. It **reads** a game, **takes** what agents report with who said it and what proves it, **shows** it on
the Floor Plan, and **asks** the owner in the Hall.

It does not drive an engine or Blender, write into a game's code, generate assets or grade pipeline steps. Until 2026-12-23 it did;
an agent does that work itself now ([floor-first-scope.md](../docs/architecture/floor-first-scope.md), tag `before-floor-first`). Do not
bring those parts back. One rule replaced the graders: **the agent that made a thing does not mark it proven.**

React 19, Zustand, better-sqlite3, Tailwind CSS 4, TypeScript 7 for checks.

Three subprojects live here and are not part of the app: `standard/` (the browser engine and the shared contracts),
`apps/marketplace` (the public site) and `tools/pof-mcp` (the tools an agent uses to talk to Poof). The app imports from
`standard/` only its contracts and its command-line runner, as `@pof-std/<package>`.

## Commands

```bash
npm run dev          # Start dev server
npm run build        # Type-check with TypeScript 7, then the production build (bare `next build` checks with v6)
npm run lint         # ESLint; clean means no output. Old findings are counted in eslint-suppressions.json: never add to it
npm run typecheck    # tsc --noEmit
npm run test         # vitest run (all tests)
npm run check:scoped # your uncommitted change: types, its lint, and every test it can break
npm run validate     # typecheck + lint + test, then standard/, the marketplace and the agent tools (full CI check);
                     # standard tests are skipped while nothing they read changed (`-- --all` runs them)
```

Run a single test file:
```bash
npx vitest run src/__tests__/lib/model-policy.test.ts
```

See a change in the app, without touching the owner's Poof (never open port 3001 or `~/.pof` for this):
```bash
npm run try -- start                        # a filled throwaway Poof on its own port and database; prints one line of JSON
npm run look -- weapons --click "Overview"  # picture, errors, failed requests, accessibility faults and the words of a page
npm run try -- stop
```

## Documentation

[`docs/README.md`](../docs/README.md) is the map; [`docs/architecture/`](../docs/architecture/overview.md) describes the app. Read the
document of a part before you change it.

**The documents mirror the code: update them in the same change** when you add or remove a part, a store, an API pattern, a table or a
convention, and `docs/README.md` when you add or remove a document.

## Where things are

| Page | What it is | Code |
|---|---|---|
| `/` | **the Floor Plan**: plan (L0), rooms (L1), records (L2), lore, the Story map, the Combat lab, and the Hall where the owner decides | `src/components/floor`, `src/lib/floor` |
| `/voice`, `/art` | the owner's verdict on takes; old art rounds, to look at | `src/components/{voice,art,workroom}`, `src/lib/{voice,workroom}` |

| Part | Code | Document |
|---|---|---|
| Decisions, facts, problems, records and work of a game (`gs_*` tables) | `src/lib/game-status` | [project-status.md](../docs/architecture/project-status.md) |
| Which games there are and where their folders are | `src/lib/games` | [game-workspaces.md](../docs/architecture/game-workspaces.md) |
| Explorations, rounds, council runs | `src/lib/decision-studio`, `src/lib/council` | [decision-studio.md](../docs/architecture/decision-studio.md) |
| Thoughts: the owner's direction, worked by an agent | `src/lib/dispatch` | [dispatch.md](../docs/architecture/dispatch.md) |
| Starting a Claude Code process | `src/lib/claude-terminal` | [prompts-and-cli.md](../docs/architecture/prompts-and-cli.md) |
| Database, stores, API envelope | `src/lib/db.ts`, `*-db.ts`, `src/stores` | [state-and-persistence.md](../docs/architecture/state-and-persistence.md) |
| Who may call a writing route | `src/lib/api-auth.ts` | [runtime-patterns.md](../docs/architecture/runtime-patterns.md) |

## Rules that keep it honest

- **A game's folder is only read.** Three writes are allowed: a thought works in its own worktree, a recipe the owner approved is saved
  under `poof/recipes/`, and the voice export writes proven lines. Read it through `src/lib/floor/read/places.ts`.
- **Two homes for files, and the folder decides.** An asset the game uses is always in the game's own folder. What only helps to manage or make the
  game is in `~/.pof/games/<id>/`. Never copy one to the other, never label a file against its folder (`homeOf` in the same file).
- **No engine, genre or kind of record is assumed.** A game names its own collections (`src/lib/game-status/records.ts`).
- **An owner's answer comes only from the owner's click.** Those routes ask for the page's token; an agent gets 403.
- **Show what is known and say what is not.** A missing fact is absent with its reason, never zero, never a pass.
- **Every writing route checks who calls** (`requireOperator` or the page token). A test reads every route.
- **Never start a real Claude session, an engine or a paid provider from a test**: replace the starter first.

### API Pattern

Routes answer `{ success: true, data }` or `{ success: false, error }` (`src/types/api.ts`) through `apiSuccess` / `apiError`
(`src/lib/api-utils.ts`). Pages use `apiFetch<T>` (throws) or `tryApiFetch<T>` (a `Result`) with **relative** addresses. An absolute address
comes from `getOriginFromRequest(request)`.

### Database

One SQLite file, `~/.pof/pof.db` (`POF_DB_PATH` points elsewhere; tests always do), WAL. Each part owns its tables in its own `*-db.ts` or
`*Db.ts`. The 16 tables of removed parts are exported and dropped at a database's first start (`src/lib/retired-tables.ts`); `reference_*` waits for the owner: do not read or drop it.

## Coding Conventions

### Git policy (harness-enforced)

**Commit on the current branch; never push.** The owner pushes after reading the log. Do not push, force-push, or open a pull request unless this session's prompt asks for it. This line exists because the harness's own default for an unattended session is to push and open a draft PR when the file says nothing (measured 2026-09-08: without such a line the agent pushed; with it the agent stopped at the commit). The gate bypass is denied to agents at the permission layer (`.claude/settings.json` `permissions.deny`: `--no-verify`, force-push) - do not work around it; if a gate is red, fix the tree.

### Import Paths
Always use `@/` alias (maps to `src/`), never relative `../../`.

### No Raw Console
Use `logger` from `@/lib/logger` — ESLint refuses `console.*` in `src/` (except `console.error`).

### No Hardcoded Hex Colors
The Floor Plan uses CSS variables. Elsewhere import from `@/lib/chart-colors` (`STATUS_SUCCESS`, `withOpacity`) or use CSS variables. ESLint enforces this.

### Scratch Storage
A folder you (or a script you write) create outside a repo's tracked tree gets a `.poof-scratch.json` marker at creation (`writeMarker` from `scripts/storage/scratch.mjs`, or `node scripts/storage/mark.mjs`), with a ttl unless it is a keeper. Capture tools cap their runs (`capRuns`). Never commit regenerable media. `node scripts/storage/sweep.mjs` shows where the disk goes; see `docs/architecture/storage-retention.md`.

### Timing Constants
All timing values (toast duration, poll intervals, time limits) come from `UI_TIMEOUTS` in `@/lib/constants.ts`.

### Result Type
Use `Result<T, E>` from `@/types/result.ts` for fallible operations.

## Testing

Vitest with setup file at `src/__tests__/setup.ts`. Tests live in `src/__tests__/`. Path alias `@` resolves to `src` in vitest config.

## AI registry (knowledge + skills)

This repo is wired to the organization's AI registry - ONE local checkout, at the path in
`.ai/manifest.yaml` under `registry.local` (default `../ai-registry`).

- **The knowledge is already loaded.** `.claude/rules/ai-registry-*.md` are links to the
  registry's generated rules: the access contract, plus a subject map for every domain in
  `.ai/manifest.yaml` `knowledge.domains`. Rules load in every session, so the corpus is in
  front of you without invoking anything. Before a design, architecture or product decision
  in a covered domain, open the governing subject - resolve it through
  `knowledge/<domain>/index.json` (`subjects["<slug>"].file`), never by building a path from
  a slug. Where this repo falls short of the standard, that is a deviation to record, not a
  reason to lower the standard. `/consult <topic>` does the same read deliberately and logs
  it so the registry can see which knowledge is actually reached for.
- **Shared skills are links, not copies.** Every name in `.ai/manifest.yaml` `skills:` is
  linked from `.claude/skills/<name>` into the registry's lane, so there is exactly one file
  on this machine: editing a shared skill from this repo edits the registry's file, and the
  change is live in every project immediately. Never copy a registry skill in - a real
  directory under `.claude/skills/` is a project-owned skill and must carry its own name.
- **After changing the manifest**, re-link with `node <registry>/scripts/link-registry.mjs`
  (`--check` verifies without writing). Project-specific configuration for a shared skill
  lives in its committed overlay, e.g. `.claude/perfect/config.md`.
