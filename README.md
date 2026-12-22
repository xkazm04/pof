# Pillars of Fortune (PoF)

> **To start a NEW game from a marketplace genre:** follow [START.md](START.md).

> **Are you an agent asked to bring a user's game into Poof?** Read
> [docs/agents/bring-a-game-into-poof.md](docs/agents/bring-a-game-into-poof.md) first: how to start
> Poof, connect its tools, and onboard the game. Everything below describes the app itself.

Poof is an AI-assisted game studio that runs on your machine, for games on any engine: Unreal Engine 5, Godot, or Poof's own browser engine for phones and desktop browsers. It keeps each game's project status (design decisions, problems, evidence, assets) on the Floor Plan, lets the owner compare design variants and pick one in the Decision Studio, and runs content pipelines from idea to engine. The modules below began as a UE5 C++ companion and still serve UE5 games.

## Philosophy

Game development in UE5 C++ is a multi-year, multi-system endeavor. PoF exists to reduce the cognitive overhead by:

- **Breaking the work down** — every module (combat, animation, loot, UI, audio, etc.) has a curated checklist of implementation steps with embedded UE5 best-practice prompts.
- **Tracking what's done** — a Feature Matrix records implementation status and quality scores across all modules, so you always know where you stand.
- **Connecting the dots** — a dependency graph between features surfaces the Next Best Action and prevents building on missing foundations.
- **Learning from mistakes** — build errors are fingerprinted and stored so the same mistake isn't repeated twice.
- **Evolving prompts** — an A/B testing engine measures prompt effectiveness and promotes winners automatically.

## Key Features

**Module System** — 37 domain modules across 7 categories (character, combat, loot, animation, materials, level design, AI, multiplayer, asset generation, etc.) each with checklists, quick actions, and knowledge tips. Over 170 checklist items and 100+ quick actions total.

**Integrated CLI Terminal** — Spawns Claude Code directly from the UI. Domain-specific skill packs are injected into prompts based on context (souls-combat, loot-itemization, projectile-systems, etc.). A callback system (`@@CALLBACK:<id>` markers) lets Claude submit structured results back to the app automatically.

**Feature Matrix** — Per-feature implementation tracking with statuses (implemented / improved / partial / missing), quality scores 1-5, and historical review snapshots. Tracks 300+ unique features with cross-module dependency resolution.

**Evaluator** — 4-pass deep evaluation (ground-truth, structure, quality, performance; plus a 5th combat-trace pass for arpg-combat) with cross-module correlation, pattern extraction, and a finding collector that rolls up issues into actionable fix plans.

**Game Director** — Session-based analysis that reviews your project holistically, tracks findings over time, and detects regressions between sessions.

**Prompt Builder** — Composable 6-section prompt architecture (project context, domain context, task instructions, UE5 best practices, output schema, success criteria) ensures consistent, high-quality AI interactions.

**NBA Engine** — Next Best Action recommendations scored 0-100 across five dimensions: urgency (dependency blockers), success probability (pattern track record), impact (features unblocked), recency (evaluator recommendations), and readiness (dependencies met).

**PoF Bridge** — Live connection to the UE5 companion plugin for real-time manifest data, test execution, snapshot management, live coding, and compilation feedback.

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
| Virtualization | react-window |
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
├── app/                 # Next.js App Router + 140+ API routes
├── components/
│   ├── cli/             # Terminal UI, task queue, skills, UE5 build parser
│   ├── layout/          # App shell (TopBar, Sidebar, ModuleRenderer, CLI panel)
│   ├── modules/         # All feature modules by category
│   │   ├── content/     # animations, audio, materials, level-design, models, ui-hud
│   │   ├── core-engine/ # aRPG modules + unique visualization tabs
│   │   ├── evaluator/   # Quality dashboards, pattern library, GDD compliance
│   │   ├── game-director/ # Session tracking, regression detection
│   │   ├── game-systems/  # AI, physics, multiplayer, dialogue, packaging
│   │   ├── project-setup/ # Project wizard, path browser, build verification
│   │   ├── visual-gen/    # Asset Studio: forge, material lab, Blender pipeline, scene composer
│   │   └── shared/      # FeatureMatrix, QuickActions, RoadmapChecklist
│   └── ui/              # Reusable primitives (Badge, Card, ProgressRing, etc.)
├── hooks/               # 30+ custom React hooks
├── lib/                 # Core business logic, DB layers, prompt builders
│   ├── claude-terminal/ # CLI service, session manager, stream-json parser
│   ├── evaluator/       # Deep eval engine, finding collector, correlation
│   ├── pof-bridge/      # UE5 plugin bridge client, connection manager
│   ├── prompts/         # Per-module prompt builders (animation, material, etc.)
│   └── *.ts             # NBA engine, event bus, lifecycle, feature defs, etc.
├── services/            # Cross-store bridges
├── stores/              # 20 Zustand stores
└── types/               # TypeScript definitions
```


## Module Breakdown and Systems

PoF's 39-module catalog, visualization tabs, evaluator subsystems, CLI/task system, prompt engineering pipeline, NBA engine, database layer, state stores, and API surface are documented in detail in [docs/](docs/) rather than here:

- [docs/features/README.md](docs/features/README.md) — the current feature/pipeline map
- [docs/architecture/overview.md](docs/architecture/overview.md) — system architecture and subsystem index
- [docs/architecture/module-system.md](docs/architecture/module-system.md) — module registry, feature dependency graph, NBA engine
- [docs/catalog/index.md](docs/catalog/index.md) — the catalog pipeline chassis
