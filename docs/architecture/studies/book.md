# The design book

Somebody new to a game, or its owner after half a year, needs to read what it is, not to click through it. The book is the whole
design in reading order. It is made anew each time, so it is never out of date. It writes nothing of its own: where nothing was written, it says so.

`src/lib/studies/book/book.ts`, pure:

```ts
export type ChapterId = 'decided' | 'rules' | 'world' | 'people' | 'story' | 'things' | 'open';
export interface BookEntry { node: string; name: string; text: string; state?: string; facts: [string, string][]; refs: { node: string; name: string; why: string; href?: string }[]; href?: string }
export interface BookPart { title: string; entries: BookEntry[] }
export interface BookChapter { id: ChapterId; title: string; count: number; parts: BookPart[] }
export interface Book { title: string; chapters: BookChapter[]; words: number; gaps: { chapter: ChapterId; says: string }[] }
export function bookOf(world: StudyWorld): Book;
export function bookMarkdown(book: Book): string;
```

| Chapter | Title | Holds |
|---|---|---|
| `decided` | What was decided | decisions `confirmed`, `locked` or `evidenced` |
| `rules` | What always holds | rules |
| `world` | The world | lore, one part for each section (the words before `/` in the node's key) |
| `people` | The people | characters |
| `story` | The story | one part for each act, with its name: the act itself first, then the quests that belong to it (`belongs-to`); then "Without an act" with the other quests; then "Achievements" |
| `things` | The things in it | one part for each collection, with its label, in the order of the world |
| `open` | What is open | one part "Decisions": those `open`, `asked`, `proposed` or `blocked`; one part "Problems": those not `fixed` |

- All seven chapters are always there, in this order. A part without entries is left out. A chapter with one part gives it an empty title,
  but `story`, `things` and `open` always name theirs. `count` is the entries of all parts.
- Entries stand in the order of the world; records by category, then by name (those without a category last).
- `text` of a record is its whole summary, of any other node its `text`; without either it is `''`. An unreadable node says `It could not be read.`
- `facts` of a record: the plain values of its `data` (text up to 200 characters, numbers, yes and no), in their order, at most 12. The label is the
  key in words: `maxHealth` and `max_health` are `Max health`. What lies deeper is left out.
- `refs`: what the node's edges lead to, each target once, but not `uses-file`, `speaks-of` and `governed-by`.
- `words`: the words of all names and texts. `gaps`: for an empty chapter a sentence that says that nothing is written there; and for one in which entries have no
  text, how many of how many. In the order of the chapters.
- `bookMarkdown`: `#` the title, `##` a chapter, `###` a part with a title, `####` an entry; then its text, its facts as a list (`- **Max health:** 40`) and `See: A, B.`
  An empty chapter says `Nothing is written here yet.` What stands in a name or a text can not become a heading, a list, a link or HTML.
- 5,000 nodes take under a second.

`study` answers `{ book }`, and with `?as=markdown` `{ markdown }`. `?chapter=<id>` gives that chapter alone (its gaps with it); an unknown one is refused.

**The page:** the words and the gaps on top, a table of contents that stays in reach while one reads, the text as something to read (no cards, a line no
longer than 70 characters), each name a door to its page. "Save as a file" gives the Markdown as `<title>.md`; "Print" gives the book alone, without the frame.
