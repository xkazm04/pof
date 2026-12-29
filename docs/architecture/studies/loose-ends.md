# Loose ends

A large design frays: a quest names a key that nobody made, a smith is written twice under two spellings, a decision was put
off and forty things stand on it by now. Each is small and none is seen, since nobody reads everything.

`src/lib/studies/loose-ends/ends.ts`, pure:

```ts
export type EndKind = 'missing' | 'waiting' | 'twice' | 'empty' | 'alone';
export interface End { kind: EndKind; node: string; name: string; says: string; others: string[]; weight: number }
export interface LooseEnds { counts: Record<EndKind, number>; ends: End[] }
export function looseEnds(world: StudyWorld): LooseEnds;
```

| `kind` | An end is | `others` | `weight` |
|---|---|---|---|
| `missing` | one node that `lost` leads to and that is not there; `name` is what stands after the last `/` or `:` of its id | those that name it | how many |
| `waiting` | a decision `open`, `asked`, `proposed` or `blocked` that an edge leads to | those that stand on it | how many |
| `twice` | records, lore, characters, quests or acts that seem to be one thing (below) | all but the first | how many are alike |
| `empty` | a record with no summary, no data and no parts that an edge leads to | those that stand on it | how many |
| `alone` | a record no edge leads to or from, in a collection of at least 4 in which at least half of the others have an edge | none | 1 |

- **Which edges count:** all but `speaks-of` and `governed-by`. Edges count between readable nodes, including self-links. Lost references count from readable sources. An unreadable record is excluded from its collection for the alone check.
- **`twice`:** names are compared without case, accents, spaces and signs, and without `the`, `a` or `an` in front. Alike are equal names, and pairs of names each of at least 6
  such characters with one character more, less or other. Names that differ in a digit are not alike (`Guard 1`, `Guard 2`), and two that a counting edge joins are
  not either: somebody knows of both. What is alike by way of a third is one end. `node` is the first of them in the order of the world.
- `says` is one sentence for the owner with the names in it, at most three and then how many more.
- Order: as the kinds stand in the type; then the larger `weight`; then the name; then the id. `others` stand in the order of the world, each once.
- 10,000 nodes take under a second, also when all have names of the same length.

`study` answers `{ counts, ends, more }`, each end with `href?` and `others: { node, name, href? }[]`. `?kind=` gives one kind (the counts stay whole), `?limit=` (1 to 500, 100 if not said) and `?offset=` a part;
`more` is how many come after. Offset is zero-based and defaults to zero. Unknown or repeated options and invalid values raise `StudyAsk`.

**The page:** the five counts on top, each a button that shows only that kind and says so (`aria-pressed`); below, the ends under their kind with a sentence what
that kind means and what to do about it; the others of an end folded when there are more than three; "Show more" and "Previous page" move through the answer a page at a time. Selecting a kind starts at its first page and selecting it again clears the filter. With none at all the page says that nothing is loose and what was looked at. Primary and related names with addresses use `NetDoor`. The controls are available from the keyboard.
