# What a reader found in the record access

Read on 30 December 2026, most of it proved with a throwaway test. Mend each at its cause, with a test that fails without the mend, and
delete this file at the end. The document that says how it has to be is [many-hands.md](architecture/many-hands.md); correct it where it is silent.

1. **`basedOn` does not protect agents that share a name** (`src/lib/game-status/records.ts`, `checkMark` and the list `changedBefore`). A change by the same `by` is
   skipped, and the tool's default name is the same for every agent. A reads, B sets `data.price` to 99, A writes with its old mark: 200, and the price is back.
   What counts is whether the record changed after the mark, whoever did it; a caller's own later write must not lock it out without a way on: the answer gives the new mark.
2. **Two list entries removed in one change remove the wrong ones** (`records.ts`, `set` with `null` at `data.list.0` and `data.list.1`). All paths of one change
   mean the record as it was before it. Where a number may have shifted by somebody else's change, the answer must not guess.
3. **Paging skips records when one is removed in between** (`src/app/api/games/[gameId]/records/route.ts`): the next page starts by a count, not after the last record given.
   The same for every list an agent pages through here.
4. **The last page's `asOf` hides changes to earlier pages.** The mark that protects a whole read is the first page's: it goes along with `next`, so that every page gives that one.
5. **A mistyped collection in a search reads as "nothing found"**, with `text` or `ids`: it is a 404 that names the collections there are.
6. **The room's search lost abilities in a game's own collections** (`src/components/floor/rooms/model/view.ts`): `mec` for "meč", `meč starý`, `missing`, `missing:art` and
   `category:weapon` found something before. Both hold: those, and words anywhere in the record. Damaged records are found by their name and id.
7. **A page of search results has no size limit** (`route.ts`): 200 records with 60 matching fields each gave 1.26 million characters. A record names its first few places and how many more
   there are, and a page ends by size as the whole records do.
8. **Search finds text that `changeRecords` then refuses:** case and composed or decomposed letters differ. What search shows as an excerpt can be given as `from`; when it is not unique or differs in
   case, the answer says which it is. Notes of parts are not searched as fields one can change, or the answer says how they are changed.
9. **A phrase broken across lines is missed:** any run of white space is one space, in the search and in `from`.
10. **The game net misses names spoken in a record's `data`** (`src/lib/game-net/read.ts`): text in `data` speaks of others like the summary does. It stays quick with 5,000 records.
11. **`changeRecords` cannot empty a summary, and its reasons mislead:** `was` on `image`, `tags` or `links` says "no longer matches" though the field is not supported there.
