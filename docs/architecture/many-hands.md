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

- Words are found as a person would: in any case, however they are composed (NFC or NFD), in any script, whole words only when `&whole=1`. The
  name, category, tags, summary, the reasons of links, every text and number in `data`, the notes of parts and the source are
  searched, and the ids a record names in `links` and `data`, so that `text=brother-osk` finds who refers to him.
- Each hit says the record's collection, id and name, and `where`: the field (`summary`, `data.price`, `links.2.why`) and the words around it.
- `found` is how many records there are in all. A page that does not hold them all says so in `next`, and a damaged record
  that could not be searched is named. **An answer never looks complete when it is not.**
- `&notText=` may be given beside it (records with the one and without the other).

**The game net** no longer leaves out a name that two nodes share: what speaks of it gets a `speaks-of` edge to each of them,
and `why` says that the name is shared. These edges stay hints (`sure: false`).

## 2. Reading much at once

- `GET .../records?collection=<id>&whole=1`: the records in full, in their order, as many as fit into 200,000 characters of
  answer, `next` for the rest. With `text` it is the hits in full. `&ids=a,b,c` (up to 200) gives those, and names the ones that are not there.
- Every answer that lists records carries `asOf`: the mark of the moment they were read, for section 3.
- `poof_records_get` takes the same (`text`, `whole`, `ids`, `from`), and its description says in its first lines which of them to use for what.
- Reading 5,000 records whole takes under a second on the server, and a search over them under half a second.

## 3. Changing without taking away

`op: "changeRecords"` `{ changes: [...], reason?, by? }` on `status/write`: up to 500 changes to records of any collection, each worked
into the record **as it is stored now**, not as it was when it was read:

```ts
{ collection, id,
  text?: { in: string; from: string; to: string }[],   // in: 'name' | 'category' | 'summary' | 'source' | 'data.<path>'; every place where `from` stands
  set?: Record<string, Json | null>,                   // 'category', 'state', 'data.price', 'data.needs.iron-bar'; null takes it away
  was?: Record<string, Json | null>,                   // what a field must hold now for the change to be made
  link?: { collection, id, why? }[], unlink?: { collection, id, why? }[], tag?: string[], untag?: string[] }
```

- Two agents who change different things in one record both keep their change, in either order.
- A change that no longer fits (`from` is not there, `was` does not hold, the record is gone or damaged) is not made. It is named in
  `notMade` with what stands there now; the others are made. The answer says `changed`, `unchanged` and `notMade`. A change is made whole or not at all.
- `data.<path>` names keys with dots; a key with a dot in it is written `data["a.b"]`. A path through a list uses its number. The limits
  and rules of a record hold as in `setRecords`, and so do its `affects`, its files not found and its history (one line, with the reason).
- `setRecords` stays, for new records and for writing one whole. With `basedOn: <asOf>` it refuses the records somebody else changed
  after that mark, each by name with who and when, and writes none of the call. Without it, its answer says in `changedBefore` which
  of the records it wrote had been changed by somebody else in the ten minutes before, so an agent looks again.
- `removeRecords` takes `basedOn` in the same way.

## 4. What the agent is told

The guide's section on records says the way of working in a few lines: search for the words and for the ids, not only along the links;
read whole pages; change with `changeRecords`; search once more at the end for what should be gone. `poof_status_get` names
in `next` nothing new. The guide does not grow by more than 900 characters: what the tools say of themselves is not said twice.

## 5. What a person sees

The search of a room (`F`) finds the same words in the same fields, and says how many records hold them. A record changed by several
hands says so in its history, one line per change with who and why. No page shows an id, a path or a mark; the Sources window
does, as before.
