# Balance

Forty swords made in ten sittings are not balanced: one costs nothing and beats all, one has a number too many. Nobody sees it in a list of pages.
This study lays the numbers of one collection beside each other. It does not say what is right, only what stands out, and from what.

`src/lib/studies/balance/numbers.ts`, pure:

```ts
export interface Standout { node: string; name: string; value: number; says: string }
export interface NumberField { path: string; label: string; count: number; missing: string[]; min: number; max: number; median: number; standouts: Standout[] }
export interface NumberRow { node: string; name: string; category?: string; href?: string; values: Record<string, number> }
export interface Numbers { collection: string; fields: NumberField[]; rows: NumberRow[] }
export function numbersOf(world: StudyWorld, collection: string, category?: string): Numbers;

export interface Worth { node: string; name: string; gain: number; cost: number; worth: number; beatenBy?: { node: string; name: string } }
export interface WorthOf { list: Worth[]; left: { node: string; name: string; why: string }[] }
export function worthOf(numbers: Numbers, gain: string, cost: string): WorthOf;

export interface Break { from: string; to: string; says: string }
export function breaksOf(numbers: Numbers, along: string, path: string): Break[];
```

- **Fields:** every number in `data`, down to four levels, by its path (`damage.max`). Not a number in quotes, not what stands in a list, not one that is not finite. A field is there when two records have it.
  A dot or backslash inside a key is escaped as `\.` or `\\`, and an empty key is written `\0`. Use the escaped paths for comparison parameters.
  Fields stand by `count`, the larger first, then by path. `missing` are the nodes of the records without it. `label`: `damage.max` is `Damage max`, `maxHealth` is `Max health`.
- **Rows:** every readable record of the collection (and category), by name, also one without any number. `median` of an even count is the middle of the two.
- **Standouts** need 5 values. `spread` is the median of the distances from the median. With a spread above 0, a value stands out when its distance is more than 4.5 times
  the spread. With a spread of 0, every value other than the median stands out. The farthest first. `says` names value, median and how many times the median it is
  (not that when the median is 0 or the signs differ).
- **Worth:** `gain / cost`, the largest first, then by name. A record without one of the two, with a cost of 0 or less, or with a ratio outside the finite numeric range is in `left` with the reason. `beatenBy` is a record of the list
  with at least as much gain for at most the cost and better in one of them; of several the one with the most gain, then the least cost, then the first by name.
- **Breaks:** the records with both, by `along`, those that are equal there taken together by their median of `path`. Where the whole goes up (the last is above the first), each step at
  which it falls is a break, and the other way round. Fewer than 3 different values of `along`, or a last like the first, have none. `from` and `to` are the values of `along`, as text.
- 5,000 records with 20 numbers take under a second.

`study` answers `{ collections: { id, label, fields }[], categories?, numbers?, worth?, breaks?, along?, path? }`: the collections that have a field, the most fields first; `categories` of the selected collection's readable records; `numbers` of `?collection=` (else the first of
them) and `?category=`; `worth` with `?gain=` and `?cost=`; `breaks` with `?along=` and `?path=`. A collection or field that is not there, or half a pair, is refused.

**The page:** the choice of collection and category; the fields as a table (count, smallest, median, largest) with the standouts as marks on one line between smallest and largest, each a door with its sentence, and as
words for who does not see it; "What it is worth": two choices of a field and the list, the beaten ones with who beats them; "Along": two choices, the steps drawn as a line with the breaks marked and said. All
records in a table that sorts by each column. With no numbers in any collection it says so, and how an agent gives a record numbers (`data`).

The collection list counts fields before filtering by category. Comparisons use fields shared by at least two records in the current selection. The category chooser always offers all named categories in the selected collection. Choose **All categories** to see every readable record. Changing either filter clears the comparisons.

The record table sorts names, categories and numeric fields, with missing values last in either direction. It shows 25 rows at a time. Wide tables scroll inside their own focusable region at phone widths.
