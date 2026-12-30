# Poof

> **To start a NEW game from a marketplace genre:** follow [START.md](START.md).

> **Are you an agent asked to bring a user's game into Poof?** Read
> [docs/agents/bring-a-game-into-poof.md](docs/agents/bring-a-game-into-poof.md) first: how to start
> Poof, connect its tools, and onboard the game. Everything below describes the app itself.

You make a game with AI agents, and after a week nobody can say what is decided, what is done and what is only claimed. Poof shows it. It is
a local web app for the person who owns the game: a **Floor Plan** of the whole game, and a **Hall** where the agents' questions wait
for an answer. It works for a game on any engine: Unreal Engine 5, Godot, or Poof's own browser engine.

- **It reads** your game: its files, its git history, the evidence its tools leave on disk.
- **It takes** what your agents report, with who said it and what proves it.
- **It shows** where the game stands, area by area, and says so when something is not known.
- **It asks you**, and hands your answer to the agent.

It does not make the game. Your agent does that, with its own tools for the engine. And the agent that made a thing does not mark
it proven: that takes a file Poof can read, from a commit Poof can name.

## The pages

| Page | What it is for |
|---|---|
| `/` | **the Floor Plan**: the plan, a room for each area, the game net and what may be out of date, the records in it, design rules checked against the game's records, the game's lore, the story map with what each choice changes, the Combat lab's measured time to kill, and the Hall |
| `/voice` | listen to recorded lines and approve them, cast the parts |
| `/art` | look at old picture rounds (pictures are judged in the Hall) |

An agent talks to the same app through the [`pof-mcp`](tools/pof-mcp) server: it writes decisions, problems, evidence and work, puts variants up for you to
compare, and reads your clicks.

## Getting started

```bash
npm install
npm run dev -- -p 3001
```

Open [http://localhost:3001](http://localhost:3001). Port 3001 is the convention, and the agent guide assumes it; plain `npm run dev` takes port 3000,
where other tools often live. Everything stays on your computer: one SQLite file and the media beside it, in `~/.pof`.

Poof opens only on the computer it runs on. To use it on your phone, open `http://<your computer's address>:3001` there, press **Ask to use this
device**, and allow it on your computer ([how that works](docs/architecture/devices.md)).

## Scripts

```bash
npm run dev          # Development server
npm run build        # Type-check with TypeScript 7, then the production build (bare `next build` checks with v6)
npm run lint         # ESLint
npm run typecheck    # TypeScript check
npm run test         # Run tests
npm run test:watch   # Vitest in watch mode
npm run validate     # typecheck + lint + test, then the Standard, the marketplace and the agent tools
```

## What is in this repository

```
src/
├── app/                 # Next.js pages and API routes
├── components/          # floor/ (the Floor Plan), voice/, art/, story/, sim/, ui/ (shared parts)
└── lib/                 # floor/, game-status/, decision-studio/, council/, games/, voice/, story/ and more
tools/pof-mcp/           # The MCP server an agent uses to talk to Poof
plugins/poof/            # The Claude Code plugin that starts a new game
standard/                # The Standard: browser engine, shared contracts, genre starters
apps/marketplace/        # The public marketplace site
games/                   # Material of games that is kept here
scripts/, tools/asset-gen/, ue/PoFToolset/   # An agent's own tools for pictures, Blender and Unreal
docs/                    # Documentation and knowledge
```

Built with Next.js 16, React 19, Zustand 5, better-sqlite3, Tailwind CSS 4, Framer Motion, Zod 4 and Vitest.

## Documentation

[docs/README.md](docs/README.md) is the map of all documents. Good places to start:

- [docs/architecture/overview.md](docs/architecture/overview.md): what Poof is made of, and which document covers which part
- [docs/architecture/floor-plan.md](docs/architecture/floor-plan.md): how the Floor Plan works
- [docs/architecture/project-status.md](docs/architecture/project-status.md): the facts behind it, and how an agent writes them
