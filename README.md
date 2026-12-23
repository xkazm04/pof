# Pillars of Fortune (PoF)

> **To start a NEW game from a marketplace genre:** follow [START.md](START.md).

> **Are you an agent asked to bring a user's game into Poof?** Read
> [docs/agents/bring-a-game-into-poof.md](docs/agents/bring-a-game-into-poof.md) first: how to start
> Poof, connect its tools, and onboard the game. Everything below describes the app itself.

Poof is an AI-assisted game studio that runs on your machine, for games on any engine: Unreal Engine 5, Godot, or Poof's own browser engine for phones and desktop browsers. It keeps each game's project status (design decisions, problems, evidence, assets) on the Floor Plan, lets the owner compare design variants and pick one in the Decision Studio, and runs content pipelines from idea to engine. It began as a UE5 C++ companion and still serves UE5 games.

## Philosophy

Game development is a multi-year, multi-system endeavor. PoF exists to reduce the cognitive overhead by:

- **Breaking the work down**: every kind of content (items, quests, creatures, abilities, zones, music) has its own pipeline of small steps, from the concept brief to the asset in the engine.
- **Tracking what is done**: a step passes only when its own check has read the result. A check that could not run says so and is never counted as a pass.
- **Connecting the dots**: the Floor Plan shows each area of a game with what was measured, what is missing and what waits for the owner.
- **Keeping the evidence**: verdicts, runs and decisions are stored with what they were based on, so a claim can be checked later.

## Key Features

**Floor Plan** (`/`): one map per game, with a room for each area, record pages, and the Hall, where the owner answers questions and picks between options. See [floor-plan.md](docs/architecture/floor-plan.md).

**Studio**: agents draw up variants of a design question; the owner compares them and picks one. See [studio.md](docs/architecture/studio.md) and [decision-studio.md](docs/architecture/decision-studio.md).

**Production**: the catalog pipelines. Every step has a view, a Produce action that dispatches Claude or a generator, and an acceptance verdict that is derived, never ticked by hand. See [docs/catalog/index.md](docs/catalog/index.md).

**Pipeline status** (`/status`): how far every step of every pipeline is proven, and by what evidence.

**Agents**: the app starts Claude Code for its own tasks, the build harness works through a plan unattended with its gates, and the [`pof-mcp`](tools/pof-mcp) server gives any agent the same tools without the browser. See [prompts-and-cli.md](docs/architecture/prompts-and-cli.md).

**PoF Bridge**: a live connection to the UE5 companion plugin for manifest data, test execution, snapshots, live coding and compile feedback.

**Marketplace and the Standard**: genre starters, engine packages and a story player for games that run in the browser. See [START.md](START.md) and [standard.md](docs/architecture/standard.md).

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js 16, React 19 |
| State | Zustand 5 (with persist) |
| Database | better-sqlite3 (WAL mode, stored at `~/.pof/pof.db`) |
| Styling | Tailwind CSS 4, Framer Motion |
| Testing | Vitest |
| Validation | Zod 4 |
| Code Highlighting | Shiki |
| Icons | Lucide React |
| 3D | three.js, React Three Fiber |
| Notifications | Sonner |

## Getting Started

```bash
npm install
npm run dev -- -p 3001
```

Open [http://localhost:3001](http://localhost:3001). Port 3001 is the convention, and the agent guide assumes it; plain `npm run dev` takes port 3000, where other tools often live. The app runs entirely locally — all data is stored in a SQLite database in your home directory.

## Scripts

```bash
npm run dev          # Development server
npm run build        # Type-check with TypeScript 7, then the production build (bare `next build` checks with v6)
npm run lint         # ESLint
npm run typecheck    # TypeScript check
npm run test         # Run tests
npm run test:watch   # Vitest in watch mode
npm run validate     # typecheck + lint + test (full CI check)
```

## Project Structure

```
src/
├── app/                 # Next.js App Router: pages and API routes
├── components/
│   ├── floor/           # The Floor Plan
│   ├── layout-lab/      # Cockpit, Studio and Production
│   ├── status/ story/ studio-3d/ sim/   # The other pages
│   └── ui/              # Shared primitives
├── lib/                 # Business logic and SQLite access (*-db.ts)
│   ├── catalog/         # The pipelines, their checks and the canon
│   ├── claude-terminal/ # Starts Claude Code and reads its stream
│   ├── test-gate-runner/ # Runs the engine checks
│   └── prompts/         # Prompt builders
├── stores/              # Zustand stores
└── types/               # TypeScript definitions
apps/marketplace/        # The marketplace site
standard/                # Browser engine packages, genre starters, the project standard
tools/pof-mcp/           # The MCP server
games/                   # What Poof keeps about each built-in game
```

## Documentation

[docs/README.md](docs/README.md) is the map of all documents. Good places to start:

- [docs/features/README.md](docs/features/README.md) — the current feature/pipeline map
- [docs/architecture/overview.md](docs/architecture/overview.md) — system architecture and subsystem index
- [docs/architecture/module-system.md](docs/architecture/module-system.md) — the module registry and the feature dependency graph
- [docs/catalog/index.md](docs/catalog/index.md) — the catalog pipeline chassis
