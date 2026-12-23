# Contracts Pipeline

> Catalog ID `contracts` · Category Quests & Narrative · `dialogue-quests` module · 5 steps · Tracks: logic, test

**Purpose.** The quests of one game, GTAI: Uprising, one row per quest. The quest is a folder, `games/gtai/quests/<id>/`, with `quest.json` (`gtai.quest/1`) as its source of truth. The catalog row `gtai-<id>` is a copy the server writes. No step invents a quest: Produce shows what the last sync read from the folder.

## Target / starter entity
- **Contract (awaiting sync)** (`contract-awaiting-sync`): a row with no quest folder, for the walker. Every step defers at L3 with "awaiting quest sync".

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Council | rules | — | L2 · `quest.json` names its council sources and the run folder exists under `games/gtai/quests/_council/` |
| 2 | Plan | rules | — | L0 · `quest.json` parses, and `whyNotFiller` and `provenance.ownerNotes` are filled |
| 3 | Guards | manifest | — | L0 · no guard blocked, none unmeasured, and a valid `verdicts/lines.judge.json` |
| 4 | Package | manifest | — | L2 · art for every new character, and an `audio` field reserved on every line |
| 5 | In-game | manifest | — | L3 · `evidence/selftest.json` says `succeeded` and the PNG frame exists |

The checks are `CONTRACT_CHECKERS` in `src/lib/catalog/acceptance/contractsCheckers.ts`. The three answers short of a pass mean different things:
- **deferred**: no quest folder was synced into the step, or the game has not been run yet.
- **pending**: work is still to do, for example an unmeasured guard, a missing judge report or missing art.
- **fail**: the folder proves a fault, for example no source path, a file that does not parse, a blocked guard or a failed selftest.

A red guard passes only with the owner's override and its reason, and the verdict names it.

## Routes
| Route | What it does |
|-------|--------------|
| `GET /api/games/gtai/quests` | reads the folders and grades them, on every call; writes nothing |
| `POST /api/games/gtai/quests/sync` `{ questId? }` | writes the rows and submits each step through the normal write door, which grades it again; needs the operator token when one is set |

Another game id gets a 404 from the sync route.

## UE wiring
None. The game runs on Godot, no step declares Unreal assets, static checks or links, and `packagingExempt` says why there is no packaging step.

## Acceptance profile
**L0** on Plan and Guards, **L2** on Council and Package (files on disk, not Unreal source), **L3** on In-game. There is no L1 or L4 step.

## Status & notes
- **Not built:** Poof has no Godot adapter, so it cannot run the quest itself. In-game is graded from the files the game's own run leaves behind, and the verdict says Poof did not see the run.
- To change a quest, follow the quest mode of `.claude/skills/gta/SKILL.md`, then sync. Do not write the step data by hand.

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
