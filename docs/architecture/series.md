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

`seriesDb.ts` owns the series, membership, canon and stand tables. The database enforces one membership per game.
`setSeries` writes the whole series in one transaction. A replacement must keep every part that active canon or a series rule
still names and preserve the order of canon ranges. An agent may append parts and edit labels or descriptive text.
A membership, order or place change affecting fixed canon or an owner's stand requires an owner decision.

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
question to the owner in the Hall of the part it comes from. Each distinct change in a batch gets its own question.
`proposeCanon` asks the owner to adopt entries, including a first draft. Repeating an unchanged pending proposal keeps one question.
Each proposal carries a stable id, current and proposed fields, and a base revision. The series page compares the fields and offers
Accept and Decline. Both decisions close the Hall question and record the decision. Acceptance applies the shown proposal only
if its base revision still matches. If the underlying facts have changed, the page reports the conflict and the question stays open.
There can be at most 5,000 active entries. A write accepts up to 200 entries at once. Removal records the reason and retires the entry's stands.
Older Hall questions stored only prose. Submit a fresh proposal to review their fields and record a Series decision.

## 3. What a part does with it (`src/lib/series/carry.ts`, pure; table `gs_carry`)

For each entry that holds in a part (`since` not after it, `until` not before it, not the part it comes from), the part's **stand** is:

| `state` | When |
|---|---|
| `kept` | the part said so (`op: "carry"`, `kept`, with the node that shows it), and that node is there |
| `changed` | said so, with the reason and what holds instead; for a `fixed` entry only by the owner |
| `left out` | said so, with the reason |
| `against` | a rule is broken, the evidence is gone or unreadable, the game is unavailable for a recorded stand, or a change to fixed canon awaits owner confirmation |
| `not said` | nothing was said. Never counted as kept |
| `not expected` | the part is `other`, or an earlier part left the entry out and this part did not give it a stand |

A main part passes on its resolved changes and omissions. A side story passes them on only with `gives: true`. Another telling neither takes
nor gives canon, and its own source entries are visible at the source. Fixing an open entry puts earlier agent changes against canon until
the owner confirms them. While the entry is fixed, replacing one of those changes also needs an owner decision.
On upgrade, Poof preserves existing changes on active fixed canon as confirmed. Legacy rows recorded the author name
without an owner flag, so the upgrade uses the effective fixed stands at migration. Legacy changes on open canon
still need confirmation if the entry becomes fixed later.
A kept stand must name a readable node when written. For `outcomes` with `stands: all`,
a stand says for **each** outcome how the part honours it. When there is no conflict or inherited omission, a missing
outcome makes the stand read `not said` and names the missing outcome.

```ts
export type CarryState = 'kept' | 'changed' | 'left out' | 'against' | 'not said' | 'not expected';
export interface Stand { entry: string; game: string; state: 'kept' | 'changed' | 'left out'; node?: string; why?: string; says?: string; outcomes?: Record<string, string>; gives?: boolean; confirmed?: boolean; by: string; at: string }
export interface CarryWorld { gameKnown?(game: string): boolean; nodeThere(game: string, node: string): boolean; nodeUnreadable?(game: string, node: string): boolean; broken(game: string, entry: string): string | undefined }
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

`SeriesRuleSchema` in `src/lib/game-status/ruleShape.ts` adds `since` (a game in the series) and optional `canon` (entry ids) to a design rule.
`setSeriesRules(seriesId, { rules, by? })` writes 1 to 200 rules at once by id and returns `{ added, updated, unchanged, total }`.
There are at most 500 rules per series. A repeated id or a start outside the series refuses the whole write.
`departRule(gameId, { rule, reason, by? })` takes the inherited read id `series~<id>` and records who departed, when and why.
It also accepts the original series rule id for existing callers.
The game's rules read marks an inherited rule with `series` and `seriesRule` and uses `series~<id>` as its read id so local ids can coexist.
The plan and task brief report an agreed departure as `departed` with its reason. A broken rule naming an entry puts that entry against the canon in the part even after an inherited omission. A recorded departure resolves the rule conflict.
The tables are `gs_series_rules` and `gs_rule_departures` in `src/lib/game-status/statusDb.ts`. Their reads and writes live in `src/lib/series/seriesRules.ts`.

## 5. Work that carries over (`src/lib/series/takeOver.ts`)

- `op: "takeOver"` `{ from: { game, collection, ids | all }, collection?, as?: "same" | "older" | "changed", why?, by? }` copies records into this
  game: name, category, tags, summary, data and links, with `origin: { game, collection, id, at }`. **Parts do not come along as done:** each reads `todo` with the
  note where it was done, since the proof is in another game. Files are named with the game they are in and not copied. Links to records
  that did not come along are kept in `origin` and named in the answer.
- **Drift:** a record with an origin says whether the original changed since, and in what (field by field, both values). The owner or agent
  settles it: take the new value, or keep one's own with a reason.
- Taking over the same twice adds nothing.

The destination uses the original record ids. Links follow records copied in the same call or already carried over from
the source game, including records carried into a different collection. Later copies repair previously omitted links when their targets become available.
The write returns `{ collection, destinations, added, unchanged, omittedLinks }`. The collection is the requested destination for new records, and
`destinations` contains the actual addresses of all selected copies, including existing ones. An occupied destination id or a collection missing one of the source's
declared work parts refuses the whole write.

The record body holds its origin, including the reuse mode and any source file references or omitted links.
`gs_record_origins` holds the comparison baseline for the six copied fields. `GET /api/series/[id]/drift` returns
`{ drift }` for copies in the series' parts. Each row gives the destination address, its origin and `changes` with
`{ field, before, source, local }`. An absent value is `null`. If the source is unavailable the row has `missing: true`.

To settle one field, post `{ op: "settleDrift", collection, id, field, sourceAt, action, why?, by? }` to the destination game's
`status/write`. Pass the current row's `sourceAt` revision token. Use `action: "take"` to copy the new value or
`action: "keep"` with a reason to preserve the local value. Either choice advances that field's baseline and records the
settlement. A later source edit can surface fresh drift in the same field. Taking the source value runs the usual record
write impact handling so downstream work and the plan can react to the changed record.

## 6. Seeing it (`src/app/api/series/...`, `src/components/series/...`)

- `GET /api/series`, `GET /api/series/[id]` (parts, counts), `GET /api/series/[id]/canon` (`?part=`, `?state=`, `?kind=`, 200 at a time), `GET /api/series/[id]/drift`,
  `POST /api/series/[id]/write` for `setSeries` (`{ series }`, made or replaced; the id is the one of the path), `setCanon` (`{ entries }`), `removeCanon` (`{ ids, reason }`),
  `proposeCanon` (`{ entries }`), `acceptCanon` and `declineCanon` (owner only, `{ proposalId }`),
  `carry` (`{ stands: { entry, game, state, node?, why?, says?, outcomes?, gives? }[] }`, 1 to 200) and `setSeriesRules` (`{ rules }`). Each takes `by`; the owner's page
  sends `owner: true`, an agent can not. `takeOver` and `departRule` belong to the game and go to its `status/write`.
- `wire.ts` describes the series API. The index returns `{ series }`. A series detail has pending proposals and each part's `known` flag,
  carry counts, and the first two entries each for `against` and `not said`.
  Canon returns `{ entries, total, offset, nextOffset }`, with a `carry` map keyed by game on each entry. Pass `nextOffset` as
  `?offset=` to read the next page. Use `?entry=` to read one entry by id. A part filter includes its source entries when no stand state is requested.
  Series writes require operator access. The `owner: true` flag additionally requires the Floor Plan page token.
- **The page of a series:** the parts in order across the top, the canon below, one row an entry and one mark a part. A mark opens what that part
  says and the door to the node that shows it. Above it, in one sentence each: how much of the canon a part carries, what it goes against, and
  what was not said. Filters by part, state and kind; the keyboard reaches every mark; 5,000 rows stay quick.
- **One world, in order:** `?view=timeline` on the canon read returns up to 100 items per request in story order. An event begins
  in its starting part and each resolved change appears in the part that makes it. Within a part, starts and changes
  share the stored canon order. Activating an item opens that entry at its source or changed stand.
- **A game's plan** links to all series at `/series`. Members have a "Carries over" room with counts and a link to their series.
  The empty index explains how to start with registered games and `setSeries`. This game in Find searches canon sourced in or applicable to that game.
- In the brief of a part, canon that names the task's nodes or has a stand on one of them comes right after the rules, `fixed` first.
  The brief uses the words that hold in that part. The shared brief renderer already applies path redaction to canon because it processes every section. [Game net](game-net.md)
- A committed canon or inherited-rule edit invalidates previously read plans for the affected series members, even
  with an unrelated game open. Reconnecting checks warm member plans across series.

Open `/series/<id>` from the Carries over room of a member game. The canon matrix shows up to 200 rows per page
with room to scroll across the parts. A mark opens the words, reasons and evidence of that stand. The owner can edit or remove an entry from its source mark
and edit a stand from its own mark. The event view
orders canon events and their changes by the part in which they occur. In Drift, expand a record to compare
the original value when last compared, its current value and this part's value. Take the new value or supply a reason to
keep the local one. Find searches the canon sentence, names, source words, outcomes and this part's current words,
and opens the matching entry directly.

## 7. The agent's side

`poof_series_get { series?, game?, part?, state?, offset?, drift? }` lists series, reads one with its parts and counts, or reads its
canon or record drift. With `game` it finds that game's series and reads the canon for the part. Pass `nextOffset` as `offset`
for the next page. Use `seriesId` for series operations in `poof_status_write` and `gameId` for `takeOver`, `settleDrift` and `departRule`.

`poof_status_guide { topic: "series" }` describes drafting one sourced sentence per entry from a finished game's lore, decisions
and quests, getting the owner's confirmation, and checking each `not said` entry in a new part. A `kept` stand names the node
the agent saw in that part.

The status tool sends the validated operation and omits the `owner` flag, including when a whole lore or survey document forms the request body.
