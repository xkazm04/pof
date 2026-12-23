# Story Arcs Pipeline

> Catalog ID `story-arcs` · Category Quests & Narrative · `dialogue-quests` module · 3 steps · Tracks: logic, test

**Purpose.** One row is one branching storyline, held as a `pof.storygraph/1` document: its decisions, what they change, and the endings they lead to. The format is in [`docs/architecture/storygraph-standard.md`](../../architecture/storygraph-standard.md). The pipeline grades the graph, not the writing.

## Target / starter entity
- **The Ember Pact Arc** (`arc-ember-pact`): the storyline behind the quest The Ember Pact.

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Concept Brief | brief | — | L0 · `minLength(brief ≥ 300)` |
| 2 | Story Graph | graph | — | L0 · `storyGraphAcceptance` |
| 3 | Impact Walk | manifest | — | L0 · `storyWalkFresh` |

`storyGraphAcceptance` runs six checks in order, and the first that does not pass speaks:
1. The document parses.
2. The graph is whole: no dangling edge, orphan node or containment loop.
3. The endings can be reached.
4. Every variable is declared and written before it is read.
5. Every choice is real: its options change different things.
6. The text stays inside its budgets.

A finding marked error or warning fails the step. An info finding passes and is named.

`storyWalkFresh` ties the walk to the graph by a content hash. If the graph changed after the walk, the check walks the current graph itself, grades that walk and names the stored one as old. With no graph yet the step is pending.

## Produce
- **Story Graph** writes a starter graph of 14 nodes. "nodes 30" in the direction changes the size, from 4 to 64. Its text is filler.
- **Impact Walk** samples 64 walks with `pof-walker@1`. "seed 7" in the direction picks the seed. It walks the starter graph, because Produce cannot read the stored one.

## UE wiring
None. No step declares Unreal assets, static checks or links. `packagingExempt` says why there is no packaging step: the document goes into Poof's own story store (`POST /api/story/graphs`) and is read at `/story`. Links to quests, dialogs and other rows sit on the graph's nodes (`realises`), not on the catalog row.

## Acceptance profile
**L0** on all three steps. There is no L1, L2, L3 or L4 step.

## Status & notes
- A pass says the structure holds. It does not say the story is playable or good.
- What the walker reports are leads to look at. They are listed and never fail the step.
- A graph with untyped (`expr`) guards cannot be graded by the walker, and the verdict says so.
- **Not built:** nothing carries an arc into Unreal.

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
