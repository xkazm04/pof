# What changed since

Agents work at night on many things at once. In the morning the owner wants to know what is different, not to read a log. This study says what the design is now
that it was not on a day, and what stands on it and was not looked at again.

`src/lib/studies/since/changes.ts`, pure:

```ts
export type ChangeHow = 'added' | 'changed' | 'decided' | 'removed' | 'other';
export interface Change { how: ChangeHow; name: string; at: string; who: string; says: string; node?: string; href?: string; from?: string; to?: string }
export interface ChangeGroup { id: string; title: string; changes: Change[] }
export interface Touched { node: string; name: string; href?: string; because: { node: string; name: string; why: string }[] }
export interface Since { from: string; to: string; counts: Record<ChangeHow, number>; groups: ChangeGroup[]; who: { who: string; count: number }[]; touched: Touched[] }
export function changesSince(world: StudyWorld, from: string, person?: string | null): Since; // `person`: only what they changed
export function dayOf(asked: string | null, now: string): string;
```

- **The day:** `dayOf` takes a day (`2026-12-24`, from its first moment, UTC), a moment with a time zone, or `7d` (1 to 3650 days before now); nothing asked is `7d`. It answers with the moment as ISO text. What
  is no such thing, is no real day, or lies after now, is a `StudyAsk` with a sentence that shows the three ways.
- Changes are read from the cutoff through the world's `now`, both inclusive. Stored SQLite times without a zone are read as UTC.
- **Records:** made at or after `from`: `added`. Else changed at or after it: `changed`. One group for each collection, with its id and label.
- **Decisions** (group `decisions`, "Decisions", the first): the history lines with `about` that have a `from` or a `to`. All lines of one decision in the time are one change: `from` of the oldest, `to` and `who` and `at` of the newest.
  When it stands again as it stood, it is none. `name` is the node's name, else the id without `decision:`.
- **Removed** (group `removed`, "Taken out", after the collections): lines whose `kind` ends in `-removed`; `name` and `says` are what the line says.
- **Everything else** (group `other`, "Also", the last): the other lines, but not `records-set`, which the records already say. The same `what` by the same person counts once, with the newest time.
- Within a group the newest first, then by name. A group without changes is left out. `who` counts changes by who made them, the most first, then by name.
- **Touched:** the nodes an edge leads from to a record or decision that was `changed` or `decided` (not `uses-file`, `speaks-of`, `governed-by`) and that did not change since `from` themselves (by their `at`; without
  one they are not listed). `because` names those they stand on, each once. The most reasons first, then by name.
- A time that can not be read counts as before `from`. `says` is one sentence with the name in it; for a decision it says from what to what. 10,000 nodes and 5,000 lines take under a second.

`study` answers with `Since`, `?since=` being the day and `?who=` one name (its changes alone; `who` stays whole, `touched` follows from what is left). An unknown name has no changes; that is not an error.

**The page:** the choice of the time (a day, a week, a month, a day of one's own) and of who; the counts; what changed by group, with the kind of change as a word and a sign, not only as a colour; then "Look at these again",
the touched ones with their reasons. Change groups and the affected list show 20 rows until "Show all" is opened. When nothing changed it says since when, and offers a longer time.
