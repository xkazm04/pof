# Design rules: does the design agree with itself?

A game grows past what one person or one agent can hold. Each record is right when it is written, and the whole stops
agreeing with itself: a weapon nothing is weak to, a quest that rewards an item no longer there, a main story twice as
long as decided. Nobody sees it, because no page looks at all records at once.

A **design rule** is one sentence of the game's design in a form that Poof can check over the game's own records
([project-status.md](project-status.md), "The game's own records"). The agent writes it, when the owner decided it. Poof
checks it at every read and says, for each rule, whether it **holds**, is **broken** and where, or **is not known**. What a
rule could not look at is never counted as fine.

Rules live in Poof's existing SQLite database. The rule check reads the current records and keeps no separate results.

## 1. A rule (`src/lib/game-status/ruleShape.ts`, client-safe)

`RuleSchema` (zod, strict) and the type `Rule`:

| Field | |
|---|---|
| `id` | a `RecordId` |
| `title` | the rule as the owner would say it, 1 to 200 characters |
| `why` | optional, at most 2000 characters |
| `weight` | `must` or `should`; `must` when it is left out |
| `collection` | the collection it looks at (`CollectionId`) |
| `where` | optional `Filter[]`, at most 8: only the records for which every filter is true |
| `must` | one condition, below |

A **path** names a value of a record: `name`, `category`, `state`, `summary`, `tags`, or `data.` and keys joined by dots
(`data.stats.damage`). A path of any other form is refused. A value is **there** when it is neither absent, an empty
string nor an empty list.

A **filter** is `{ path, is?: value[], not?: value[], has?: boolean }` with exactly one of the three, a value being a
string, a number or a boolean. `is` is true when the value is one of the list; `not` when the value is there and none of
the list; `has` when the value is there (`true`) or is not (`false`). Where the value at the path is a list, `is` is true
when any of its entries is in the list, and `not` when none is.

The **conditions** (`kind`):

| `kind` | Fields | Holds when |
|---|---|---|
| `has` | `path` | each record has a value there |
| `number` | `path`, `min?`, `max?` | each record's number lies between them, both included |
| `one-of` | `path`, `values` (1 to 200) | each record's value is one of them; of a list, every entry |
| `unique` | `path` | no two records have the same value; strings are compared without regard to case and outer spaces |
| `links-to` | `to` (a collection), `min?`, `max?`, `where?` (filters on the linked record) | each record links to that many different records of `to` |
| `linked-from` | `from` (a collection), `min?`, `max?`, `where?` (filters on the linking record) | each record is linked to by that many different records of `from` |
| `total` | `path`, `min?`, `max?`, `by?` (a path) | the sum of the numbers lies between them; with `by`, the sum of each group |
| `count` | `min?`, `max?`, `by?` | the number of records lies between them; with `by`, of each group |
| `no-circle` | none | following the links between records of this collection never comes back to where it began |
| `never-says` | `words` (1 to 200, each 2 to 80 characters) | no text of the record holds one of them as a whole word, whatever the case: its name, summary, category, tags, and every string in its `data` and in the notes of its parts |
| `beside` | `path`, `is` (`<`, `<=`, `=`, `>=`, `>`), `to` (a collection), `other` (a path) | each record's number stands so to the number at `other` of every record of `to` that it links to |

`number`, `total` and `count` need `min` or `max`; `links-to` and `linked-from` without either mean `min: 1`. `min` may not be
above `max`. `tags` and lists are no numbers. Fault messages name the field, as the other writes do.

## 2. The check (`src/lib/game-status/ruleCheck.ts`, client-safe, pure)

```ts
export interface RuleWorld { collections: { id: string; records: RuleRecord[] }[] }
export type RuleRecord = Pick<GameRecord, 'id' | 'name' | 'category' | 'tags' | 'summary' | 'state' | 'links' | 'data' | 'parts' | 'unreadable'>;
export interface RuleFinding { id?: string; name?: string; group?: string; records?: { id: string; name: string }[]; what: string }
export interface RuleResult {
  rule: string;                       // the rule's id
  state: 'holds' | 'broken' | 'unknown';
  checked: number;                    // the records it applied to and could judge
  broken: RuleFinding[];
  unknown: RuleFinding[];
}
export function checkRules(rules: readonly Rule[], world: RuleWorld): RuleResult[];
```

- One result for each rule, in the order of the rules. The findings stand in the order of the records.
- `what` is one plain sentence for the owner that names what was found and what was asked, with the numbers
  (`"Damage is 120, the rule allows at most 100"`). It holds no id of a rule and no path syntax beyond the last key.
- **Not known, never fine:** a record with `unreadable` is `unknown` for every rule of its collection, whether or not
  `where` would leave it out, and is in no sum or count. For `number`, `one-of`, `total` and `beside`, a value that is
  not there, or is no number where one is needed, is `unknown`. A link that leads to no record of the collection it names
  is `unknown` for `links-to` and `beside`, unless the rule is already met or broken without it.
  The checker uses the same bounds when the related collection is absent. A missing number on a readable linked
  record is reported even when another `beside` comparison already breaks the rule.
- A collection that is not in the world, or that `where` leaves without records, is `unknown` with one finding that says
  so, alongside any unreadable-record findings. For `count` without `by`, the known count starts at zero.
- `total` and `count` give one finding for each group, or one without `group`. A group is broken where it certainly is:
  a sum already above `max` stays broken with values unknown, when no number of the group is below zero. Otherwise a
  group with an unknown value is `unknown`. With `by`, a record without a value there is `unknown`. A list at `by` puts the
  record in each of its groups. Findings carry their contributing records. Groups with different values can share a display label.
- `no-circle` gives one finding for each group of records that lead round to each other, on its first record in the order of the
  collection. It names the shortest way round and carries every record of the group. Mending it may show the next. A record that
  links to itself is a circle of its own.
- `state` is `broken` when anything is broken, else `unknown` when anything is unknown, else `holds`.
- The two-second benchmarks cover 200 rules over 10,000 records, including a deep acyclic graph with up to five links
  per record and a branching cyclic graph with up to two.
- Rules and world are never changed.

## 3. Keeping them (`src/lib/game-status/rules.ts`, server-only)

Table `gs_rules` (`game_id, id` as key; `seq`, `body_json`, `by`, `created_at`, `updated_at`, `removed_at`, `removed_why`),
created by `ensureStatusTables`.

- `setRules(gameId, { rules: Rule[], by? }, opts?)`: adds and replaces by id, 1 to 200 in a call, in one transaction. The
  same again changes nothing and leaves no history. The answer: `{ added, updated, unchanged, total, unknownCollections? }`,
  the last naming the collections that the rules speak of and the game does not have; they are kept. An id twice in a call
  is refused. At most 500 rules a game.
- `removeRules(gameId, { ids, reason, by? }, opts?)`: marks them, with the reason. An id that is not there is refused (404)
  and nothing is removed.
- `listRules(db, gameId)`: in the order they were first written, `{ ...Rule, by, createdAt, updatedAt, unreadable? }`. A damaged
  row is listed with its id and `unreadable: true`, and reads `unknown` in the check.
- `checkGameRules(db, gameId)`: `{ rules, results }` over what is stored.
- History kinds `rules-set` and `rules-removed`.

## 4. The routes

- `POST /api/games/[gameId]/status/write` takes `op: "setRules"` and `op: "removeRules"`. The answer of `setRules` also says what the rules
  of this call came to: `came: { holds, broken, unknown }`.
- `GET /api/games/[gameId]/rules`: `{ gameId, rules, results }`. `?state=broken` leaves only those rules; `?rule=<id>` gives one rule,
  its result without the list cap. Without `rule`, each result holds at most 20 findings of each kind, and
  `more: { broken, unknown }` counts the computed findings left out of the response. An unknown state is 400, an unknown rule 404.
- `GET /api/games/[gameId]/rules?collection=<id>&record=<id>`: the rules that this one record breaks or leaves unknown.
  `state` is then what the rule comes to for this record.

## 5. The agent's side (`tools/pof-mcp`)

- `poof_rules_get { gameId, state?, rule?, collection?, record? }`, a thin call to the route.
- `poof_status_write` names the two ops, and `poof_status_guide { topic: "rules" }` says when to write a rule (when the owner decided
  something that many records must keep to; never to pass a check), shows one example of each kind, and says to read the
  broken rules after changing records and before saying that work is done.
- The turn read (`poof_status_get` with only `gameId`) says how many `must` rules are broken, when any is, as `brokenMustRules`.

## 6. The pages

The room is `/?g=<game>&at=design-rules` and a rule opens at `at=design-rules/rule:<id>`.

- **A room "Design rules"** on the Floor Plan, in the group where the game's vision stands, as soon as the game has a rule. At rest it
  says how many hold, are broken and are not known. Its list is the rules, broken ones first, and a rule's page shows the
  sentence, why, who wrote it, and the findings with doors to their records. A failed directory read leaves the
  findings visible and offers a retry for the doors.
- **A record's page** says which rules the record breaks, each with a door to the rule.
- **The Hall is not used:** a broken rule is work for the agent, not a question to the owner.
- The room, list and pages are made of the parts that are there; loading, empty and failed are told apart as everywhere else.

A rule can include `from`, the dimension id of the decision that established it. The game net connects the rule to that decision and each record in its scope to the rule. A task brief puts broken required rules first. [Game net](game-net.md)

In a series, applicable series rules appear with a series label in the same room and on record pages. A part may record a departure with a reason, visible with the check. [Series](series.md#4-rules-of-a-series)
