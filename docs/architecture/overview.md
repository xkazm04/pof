# Architecture overview

Poof (the package is still named `pof`) is a Next.js app that runs on the owner's computer. It manages the making of a game **of any engine**: it
gathers what is known about the game and shows it to the person who owns the game, who is often no developer. The work on the game is done by the owner's agent, a Claude
Code session with its own tools for the engine.

| Poof does | Poof does not |
|---|---|
| **reads** a game: its files, its git history, the evidence its tools leave on disk | drive an engine or Blender, or write code into a game |
| **takes** what agents report, with who said it and what proves it | make images, meshes, animations or C++ |
| **shows** it on the Floor Plan | run builds or engine tests |
| **asks** the owner in the Hall, and hands the answer to the agent | mark as proven what its maker says is done |

Two rules stand behind it. **The agent that made a thing does not mark it proven.** Proven needs a file that Poof can read, from a
commit that Poof can name. **An asset the game uses is always in the game's own folder**; Poof keeps only what helps to manage and make the
game ([project-status.md](project-status.md), "Two homes for files"). Why the app is cut this way: [floor-first-scope.md](floor-first-scope.md).

## How the parts meet

```
  owner (browser)                        owner's agent (Claude Code session)
     |  /  /voice  /art                    |  pof-mcp tools, the Poof plugin
     v                                      v
  +---------------- Next.js app: pages and /api routes ----------------+
  |  Floor Plan reads   status writes   Studio and council   thoughts  |
  +------+--------------------+--------------------------+-------------+
         |                    |                          |
   game folders          ~/.pof/pof.db              hidden Claude runs
   (read)                and media beside it        (thoughts, council seats)
```

- **The agent writes facts** (decisions, problems, evidence, the game's own records, assets, work, lore) through the pof-mcp tools, which call the same
  routes as the pages.
- **The owner's clicks** land at once and wait in an inbox that the agent reads on the owner's next message. The routes that record an
  owner's answer take only the page's token.
- **Poof starts a Claude process** in two cases only: a thought that the owner sent, and the seats of a council.

## The parts

| Part | Document | Code |
|---|---|---|
| Pages, work rooms, styling | [ui-shell.md](ui-shell.md) | `src/app`, `src/components`, `src/lib/shell` |
| Floor Plan and Hall | [floor-plan.md](floor-plan.md) | `src/components/floor`, `src/lib/floor` |
| The facts about a game: decisions, problems, evidence, records, assets, work | [project-status.md](project-status.md) | `src/lib/game-status` |
| Game dependencies, stale reviews and task briefs | [game-net.md](game-net.md) | `src/lib/game-net`, `src/components/floor/net` |
| Studies of the whole design: the book, loose ends, balance, what changed | [studies.md](studies.md) | `src/lib/studies`, `src/components/studies` |
| Design rules checked against the game records | [design-rules.md](design-rules.md) | `src/lib/game-status/ruleCheck.ts`, `src/components/floor/rules` |
| Games, their folders, and what is read from them (quests, voice, art, combat) | [game-workspaces.md](game-workspaces.md) | `src/lib/games`, `src/lib/voice` |
| Explorations, rounds and council runs | [decision-studio.md](decision-studio.md) | `src/lib/decision-studio`, `src/lib/council` |
| Thoughts: the owner's direction, worked by an agent in its own worktree | [dispatch.md](dispatch.md) | `src/lib/dispatch` |
| Claude runs, prompts and models | [prompts-and-cli.md](prompts-and-cli.md) | `src/lib/claude-terminal` |
| Database, media and browser storage | [state-and-persistence.md](state-and-persistence.md) | `src/lib/db.ts`, `src/stores` |
| API envelope, who may write, coding rules | [runtime-patterns.md](runtime-patterns.md) | `src/lib/api-utils.ts`, `src/lib/api-auth.ts` |
| The story map | [storygraph-standard.md](storygraph-standard.md) | `src/lib/story`, `src/lib/floor/read/story`, `src/components/floor/story` |
| Tests | [test-infrastructure.md](test-infrastructure.md) | `src/__tests__`, `vitest.config.ts` |

## Beside the app

| Folder | What it is |
|---|---|
| `tools/pof-mcp` | the tools an agent uses to talk to Poof |
| `plugins/poof` | the Claude Code plugin that brings those tools and the instructions into a game's repo |
| `standard/` | the Standard: the browser engine, the shared contracts, framework packs ([standard.md](standard.md)). The app imports its contracts and its command-line runner as `@pof-std/<package>`. |
| `apps/marketplace` | the public site ([marketplace.md](marketplace.md)) |
| `games/` | material of games that is kept here, such as `games/gtai` (quests, voices, art direction) |
| `scripts/visual-gen`, `scripts/showcase-*`, `scripts/codex`, `tools/asset-gen`, `ue/PoFToolset` | an agent's own tools for Blender, Unreal and pictures ([asset-tools.md](../agents/asset-tools.md)). The app does not call them. |

Built with Next.js 16 (App Router), React 19, Zustand 5, better-sqlite3, Tailwind CSS 4 and zod 4; checked with TypeScript 7 and
Vitest.
