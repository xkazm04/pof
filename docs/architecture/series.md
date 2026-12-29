# Series: what carries over to part two

A studio that makes a second and a third part does not begin again. It carries over a world, its people, its rules, what the
player decided, and a good part of the work. Agents forget all of it: each game is a folder of its own, and part two tells
another past than part one did. A **series** joins games that Poof already knows. It holds the **canon**, says for each game
what it does with it, and shows what was not decided yet.

Poof does not write story. It keeps what the owner and their agents settled, and says where the games disagree.

## 1. A series (`src/lib/series/seriesShape.ts`, client-safe; tables `gs_series`, `gs_series_parts`)

`SeriesSchema` and the type `Series`: `{ id, title, about?, parts: { game, label, place }[] }`: 1 to 40 games in the order of the story, each once. A game is in one series at
most. `label` is what the owner calls it ("Part two"); `place` is `main`, `side` (a side story: it takes canon and gives none unless said) or
`other` (another telling: nothing is expected of it). A game Poof does not know, or knows no longer, stays listed and reads as not there.

## 2. Canon (`src/lib/series/canonShape.ts`; table `gs_canon`)

`CanonEntrySchema` and the type `CanonEntry`. An entry is one thing that is true in the world, small enough to be kept or changed by itself:

| Field | |
|---|---|
| `id`, `kind` | `person`, `place`, `event`, `fact`, `look`, `sound`, `term` |
| `says` | the one sentence that holds, 1 to 600 characters |
| `about` | names it is about, up to 12 |
| `since`, `until?` | the part (its game's id) from which it holds, and the part after which it does not |
| `weight` | `fixed` (only the owner changes it) or `open` (a later part may, with a reason) |
| `from` | `{ game, node }`, the record, lore entry, quest or decision it was read from, and `quote`, its words there |

**Choices.** An entry of kind `event` may hold `outcomes`: 2 to 8 `{ id, says }`, the ways it can end by what the player did, and
`stands`: the id of the one that later parts take as true, or `all` when each must be honoured.

`op: "setCanon"`, `"removeCanon"`: as the rules do it ([design-rules.md](design-rules.md)): by id, whole or not at all, with a reason to
remove, the same again leaves no history. A `fixed` entry changed by anybody but the owner is refused (409) and becomes a
question to the owner in the Hall of the part it comes from.

## 3. What a part does with it (`src/lib/series/carry.ts`, pure; table `gs_carry`)

For each entry that holds in a part (`since` not after it, `until` not before it, not the part it comes from), the part's **stand** is:

| `state` | When |
|---|---|
| `kept` | the part said so (`op: "carry"`, `kept`, with the node that shows it), and that node is there |
| `changed` | said so, with the reason and what holds instead; for a `fixed` entry only by the owner |
| `left out` | said so, with the reason |
| `against` | a record of the part says otherwise: a rule of the series is broken there, or the node that shows it is gone |
| `not said` | nothing was said. Never counted as kept |
| `not expected` | the part is `other` |

A `changed` entry holds in its new words from that part on; the old words stay for the parts before. For `outcomes` with `stands: all`,
a stand says for **each** outcome how the part honours it, and one that is missing makes the whole `not said`, naming it.

```ts
export type CarryState = 'kept' | 'changed' | 'left out' | 'against' | 'not said' | 'not expected';
export interface Stand { entry: string; game: string; state: 'kept' | 'changed' | 'left out'; node?: string; why?: string; says?: string; outcomes?: Record<string, string>; by: string; at: string }
export interface CarryWorld { nodeThere(game: string, node: string): boolean; broken(game: string, entry: string): string | undefined }
export interface EntryCarry { entry: string; state: CarryState; says: string; what?: string; stand?: Stand }
export interface PartCarry { game: string; counts: Record<CarryState, number>; entries: EntryCarry[] }
export function carryOf(series: Series, canon: readonly CanonEntry[], stands: readonly Stand[], world: CarryWorld): PartCarry[];
```

One `PartCarry` for each part, in the order of the series, with the entries that hold there. `says` is the sentence as it holds in that part.
Entries stand in this order: `against`, `not said`, `changed`, `left out`, `kept`, `not expected`, and as the canon has them within each. `what` says in one
sentence why it is `against` or what is missing; `broken` gives the sentence of a broken series rule that names the entry. The last stand
of a part on an entry counts. A stand on an entry that does not hold there is not used. 40 parts and 5,000 entries take under a second.

## 4. Rules of a series

A design rule may belong to a series (`series` in place of a game): it is checked in every `main` and `side` part that has its collection,
from `since` on, and a part without the collection is `unknown` for it. A part sees them beside its own, marked as the series', and
can not remove them; it can depart from one with a reason (`op: "departRule"`), which stays visible.

## 5. Work that carries over (`src/lib/series/takeOver.ts`)

- `op: "takeOver"` `{ from: { game, collection, ids | all }, collection?, as?: "same" | "older" | "changed", why?, by? }` copies records into this
  game: name, category, tags, summary, data and links, with `origin: { game, collection, id, at }`. **Parts do not come along as done:** each reads `todo` with the
  note where it was done, since the proof is in another game. Files are named with the game they are in and not copied. Links to records
  that did not come along are kept in `origin` and named in the answer.
- **Drift:** a record with an origin says whether the original changed since, and in what (field by field, both values). The owner or agent
  settles it: take the new value, or keep one's own with a reason.
- Taking over the same twice adds nothing.

## 6. Seeing it (`src/app/api/series/...`, `src/components/series/...`)

- `GET /api/series`, `GET /api/series/[id]` (parts, counts), `GET /api/series/[id]/canon` (`?part=`, `?state=`, `?kind=`, 200 at a time), `GET /api/series/[id]/drift`,
  `POST /api/series/[id]/write` for `setSeries` (`{ series }`, made or replaced; the id is the one of the path), `setCanon` (`{ entries }`), `removeCanon` (`{ ids, reason }`),
  `carry` (`{ stands: { entry, game, state, node?, why?, says?, outcomes? }[] }`, 1 to 200) and `setSeriesRules` (`{ rules }`). Each takes `by`; the owner's page
  sends `owner: true`, an agent can not. `takeOver` and `departRule` belong to the game and go to its `status/write`.
- **The page of a series:** the parts in order across the top, the canon below, one row an entry and one mark a part. A mark opens what that part
  says and the door to the node that shows it. Above it, in one sentence each: how much of the canon a part carries, what it goes against, and
  what was not said. Filters by part, state and kind; the keyboard reaches every mark; 5,000 rows stay quick.
- **One world, in order:** the events of the canon on one line through all parts, with what changed where.
- **A game's plan** has a room "Carries over" when it is in a series: how many are kept, against and not said, and the way to the page. Find finds canon entries.
- In the brief of a part ([game-net.md](game-net.md)), the canon that speaks of the task's nodes comes right after the rules, `fixed` first.

## 7. The agent's side

`poof_series_get { series?, game?, part?, state? }`; `poof_status_write` names the ops; `poof_status_guide { topic: "series" }` says how a first canon is made
from a finished game (read lore, decisions and quests; one sentence each; propose, the owner confirms), how a new part begins (read what is not said,
answer each), and that an agent never says `kept` for what it did not see in the part.
