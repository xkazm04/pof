# Poof documentation

Poof shows a person the state of the games they make with AI agents, and takes their decisions. New here? Read
[architecture/overview.md](architecture/overview.md) first.

## The app

| Document | Covers |
|---|---|
| [architecture/overview.md](architecture/overview.md) | What Poof does and does not do, how the parts meet, where each part is |
| [architecture/ui-shell.md](architecture/ui-shell.md) | The five pages, how one leads back to another, the work rooms, styling and shared components |
| [architecture/floor-plan.md](architecture/floor-plan.md) | **How the Floor Plan works**: plan (L0), rooms (L1), records (L2), lore and the Hall; the data path and its caches, addresses, keys, how to add a kind of record |
| [architecture/project-status.md](architecture/project-status.md) | The facts behind it: decisions, problems, evidence, the game's own records, assets and whose files they are, production and work; the snapshot and its rules, every write, the inbox, the routes, the agent's tools |
| [architecture/design-rules.md](architecture/design-rules.md) | Rules of the game's design that Poof checks over all its records: the shape of a rule, the check, the routes, the agent's side and the pages |
| [architecture/many-hands.md](architecture/many-hands.md) | Search, whole-record pages and concurrent edits in large games |
| [architecture/game-net.md](architecture/game-net.md) | What a change affects, what may no longer be true, and what an agent needs to know for a task: the net of a game's records, rules, decisions and story |
| [architecture/series.md](architecture/series.md) | How games share a canon and report what each part keeps, changes or leaves out |
| [architecture/studies.md](architecture/studies.md) | Studies of the design: what each reads from the whole of it, and how one more is built |
| [architecture/game-workspaces.md](architecture/game-workspaces.md) | What a game is to Poof, how one of any engine is registered (`pof.game.json`), its folder and its evidence files; quest packages, voice, art rounds, the combat lab |
| [architecture/decision-studio.md](architecture/decision-studio.md) | Explorations with rounds of variants, the owner's pick in the Hall, and the council of models that makes variants |
| [architecture/dispatch.md](architecture/dispatch.md) | Thoughts: the owner's direction, worked by an agent in its own worktree by a recipe, reviewed, then merged |
| [architecture/storygraph-standard.md](architecture/storygraph-standard.md) | `pof.storygraph/1`: a story as a graph, what can be proved about it, the walker, the Story map |
| [architecture/prompts-and-cli.md](architecture/prompts-and-cli.md) | How Poof starts a Claude Code process, which model it uses, what it costs; the Codex dispatcher |
| [architecture/state-and-persistence.md](architecture/state-and-persistence.md) | The database and who owns which table, media files, what the browser keeps |
| [architecture/runtime-patterns.md](architecture/runtime-patterns.md) | The API envelope, who may call a route that writes, the owner's page token, coding rules |
| [architecture/devices.md](architecture/devices.md) | Using Poof from another machine: private until a device is allowed once, what its credential is, and the honest limits |
| [architecture/test-infrastructure.md](architecture/test-infrastructure.md) | Why the tests run the way they do: one database per worker, time budgets, the guards; the performance probes |
| [architecture/storage-retention.md](architecture/storage-retention.md) | Scratch folders: the marker each one carries, the sweep, capped capture runs |

## Plans

| Document | Status |
|---|---|
| [architecture/floor-first-scope.md](architecture/floor-first-scope.md) | **Accepted 2026-12-23, in progress.** Poof reads a game and is the place to manage it: what went and why, the features that come next, the owner's decisions |
| [architecture/agents-first-backlog.md](architecture/agents-first-backlog.md) | **Proposed 2026-12-31.** What Poof adds so that agents make a game headless, faster and better: 25 items in six waves, with evidence from RTAI |
| [architecture/pipelines-descope-plan.md](architecture/pipelines-descope-plan.md) | The plan before it. Its method and its record stay valid |
| [architecture/floorplan-v2-port.md](architecture/floorplan-v2-port.md) | The port of the Floor Plan from its prototype. Done 2026-12-21; read floor-plan.md for how it works now |

## Beside the app

| Document | Covers |
|---|---|
| [architecture/standard.md](architecture/standard.md) | The Standard (`standard/`): the browser engine, its boundaries and gates, the `@pof-std/contracts` formats |
| [architecture/marketplace.md](architecture/marketplace.md) | The public site (`apps/marketplace/`) |
| [../tools/pof-mcp/README.md](../tools/pof-mcp/README.md) | The tools an agent uses to talk to Poof |

## For an agent that works on a game

| Document | Covers |
|---|---|
| [agents/bring-a-game-into-poof.md](agents/bring-a-game-into-poof.md) | **The entry point**: start Poof, connect its tools, register the game, draft its status, show the owner the Floor Plan |
| [agents/floor-plan-handoff.md](agents/floor-plan-handoff.md) | Filling the rooms after the owner has settled the first decisions |
| [agents/run-hygiene.md](agents/run-hygiene.md) | One home per run, lean captures, closing a run |
| [agents/asset-tools.md](agents/asset-tools.md) | The scripts here for pictures, meshes, motion, sound and filming; Poof itself calls none of them |
| [asset-needs.md](asset-needs.md) | `scripts/asset-needs.ts`: which assets a game still needs, read from its files |

## Knowledge

For agents that design or build a game. Poof itself uses none of it.

| Page | Covers |
|---|---|
| [knowledge/genres/README.md](knowledge/genres/README.md) | Playbooks for 10 genres, from fresh public game repositories |
| [knowledge/mechanics/README.md](knowledge/mechanics/README.md) | Mechanics of 200 acclaimed games: what they share, guides by genre, one card per game |
| [knowledge/arpg-laws.md](knowledge/arpg-laws.md) | How the systems of an action RPG fit together, with numbers to start from |
| [knowledge/genre-templates/README.md](knowledge/genre-templates/README.md) | Hand-tuned character and weapon values for 8 sub-genres and 5 archetypes |
| [knowledge/craft/README.md](knowledge/craft/README.md) | Ten review checklists, one per discipline |
| [knowledge/realtime-visuals.md](knowledge/realtime-visuals.md) | Browser graphics: techniques with measured numbers, and what failed |
| [knowledge/ue5/README.md](knowledge/ue5/README.md) | Unreal Engine 5: traps, the headless editor and its tests, Epic's MCP server, video to animation, notes by area |
| [concepts/UE/README.md](concepts/UE/README.md) | Older research notes on driving the editor without hands |

## Records

Dated results and plans, kept because code or decisions cite them. They describe the day they were written, not the app.

| Folder | Holds |
|---|---|
| `research/` | Specifications and notes from research runs, the Diablo study, and the `/research` impact-map |
| `harness/` | Scan reports and what was learned from unattended runs |
| `superpowers/` | Designs and plans of single features |
| `port/`, `proposals/` | Material of the Floor Plan's port and its first content proposal |
| `security/` | Security scans |

Coding rules are in [`.claude/CLAUDE.md`](../.claude/CLAUDE.md). Change a part and its document in the same commit, and this map when you add or remove a
document.
