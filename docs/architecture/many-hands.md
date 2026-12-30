# A large design with many hands on it

A game grows to thousands of records, and several agents change them on the same day. Three things then decide whether Poof
helps or stands in the way: that an agent finds **every** place a change reaches, that it can read what it needs without asking
for each record by itself, and that two agents who change the same record at the same time both keep their change.

What was measured on 29 December 2026, with a made-up game of 4,972 records and ten agents at once, each on another wish of the owner:

| The design | Time | Tokens | Places that did not follow |
|---|---|---|---|
| files in one folder | 150 s | 4.7 million | 0 |
| in Poof | 888 s | 51.0 million | 64 |

The 63 of one wish were lines of talk and letters that name a weapon in passing and do not link to it. Nothing in Poof could be
asked for the words, and the game net had left the name out because the weapon and its recipe share it. Whole records were only to
be had one by one, so each agent asked thousands of times.

## 1. Finding every place

`GET /api/games/[gameId]/records?text=<words>`: every record of the game that holds these words, in one collection with
`&collection=`, in all of them without.

- Search ignores case, NFC versus NFD, and differences between runs of whitespace. Use `&whole=1` for whole words.
  Search covers the name, category, tags, summary, source, link targets and reasons, data keys and values, and part notes and data.
  Use `&notText=` to exclude matching records. A collection Poof has never seen returns 404 and lists the available collections.
- Each hit names its record and up to five matching places in `where`. Each place includes a field and excerpt.
  `moreWhere` counts the additional places. Copy `from` from an editable hit into a text change. Hits on part notes and part data
  direct the caller to update the named part with `setRecords`.
- `found` counts matching records across the query. `unreadableCount` counts damaged records that could not be searched.
  Their names are reported as the reader pages through. Each page fits within 200,000 serialized characters.

**The game net** looks for names in strings nested in record data as well as in the displayed text. A shared name adds a
`speaks-of` edge to each matching node, and `why` says the name is shared. These edges are hints (`sure: false`).

## 2. Reading much at once

- `GET .../records?collection=<id>&whole=1` returns full records within the same 200,000-character budget.
  With `text`, it returns full matches. `&ids=a,b,c` reads up to 200 known IDs and names the missing ones.
  `wholeUnavailable` directs the reader to `collection` and `id` when one record needs its own read.
- Pass `next` back as `from` with the same filters. The cursor continues after the last returned position, even if that
  record has been removed. The records on each page are live. Every page in the sequence keeps the first page's `asOf`
  for guarded writes. A numeric `from` remains available to start a new read by offset.
- `poof_records_get` exposes the same options. The performance checks cover reading and searching 5,000 records and
  building their game net.

## 3. Changing without taking away

`op: "changeRecords"` patches up to 500 records through `status/write`. It applies each entry atomically to the current
record and reports `changed`, `unchanged`, and `notMade` with a reason and the current value for each refusal.

```ts
{ collection, id, basedOn?: number,
  text?: { in: string; from: string; to: string; all?: boolean }[],
  set?: Record<string, Json | null>,
  was?: Record<string, Json | null>,
  link?: { collection, id, why? }[], unlink?: { collection, id, why? }[], tag?: string[], untag?: string[] }
```

- Set `category`, `state`, `summary`, or a `data` path. Use `null` to clear it. A text replacement that empties the
  summary also clears it. `was` supports those fields plus `name` and `source`, with `null` expecting absence.
  An unsupported path is reported separately from a mismatched value.
- Use `data["a.b"]` for a key containing a dot. Numeric list positions refer to the record before the entry, so removing
  more than one position preserves the intended elements. For a position taken from an earlier read, use the entry's
  `basedOn` to refuse intervening edits, or check the containing list with `was`. Unmarked paths refer to the current record.
- Text edits work on `name`, `category`, `summary`, `source` and string values in `data`. An excerpt matches across
  composition and whitespace differences. Use the case in the excerpt. The refusal distinguishes a case mismatch from
  repeated text. Give more surrounding words for a unique match, or use `all: true` to replace every exact literal occurrence.
- For `setRecords` and `removeRecords`, pass `basedOn: <asOf>`. Any later revision of a target record, including one
  under the same writer name, refuses the entire call with 409 and names the record, writer and time. Without a mark,
  `setRecords` reports recent edits in `changedBefore`, including edits under the same name.
  Successful record writes return a fresh `asOf`. History, missing files and affected records are still reported as applicable.

## 4. What the agent is told

The guide's section on records says the way of working in a few lines: search for the words and for the ids, not only along the links;
read whole pages; change with `changeRecords`; search once more at the end for what should be gone. `poof_status_get` names
in `next` nothing new. The guide does not grow by more than 900 characters: what the tools say of themselves is not said twice.

## 5. What a person sees

The search of a room (`F`) keeps accent-insensitive name and ID matching, multiple terms, and filters such as `missing`,
`missing:art` and `category:weapon`. Ordinary terms also look through stored record fields. Damaged records are searchable
by name and ID. A record's history shows one line per change with who and why.
