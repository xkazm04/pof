# The game net: what a change affects, and what an agent needs to know

An agent sees the files it opens. A game of hundreds of records, quests and decisions does not fit into what it can
read, so it changes one thing and does not know what stood on it, and it starts each task by reading too much or too
little. Poof already keeps the facts. This part joins them into one net and answers three questions from it:

1. **What does this change affect?** (sections 2 and 3)
2. **What may no longer be true?** Something changed, and what stands on it was not looked at since (section 4).
3. **What does an agent need to know for this task?** A brief of a set size, with nothing left out silently (section 5).

Everything here is worked out by rule from stored facts. No model is asked, and nothing is written by a read.

## 1. The net (`src/lib/game-net/net.ts`, pure and client-safe; `src/lib/game-net/read.ts`, server-only)

```ts
export const NODE_KINDS = ['record', 'decision', 'rule', 'lore', 'quest', 'act', 'character', 'achievement', 'asset', 'problem'] as const;
export interface NetNode {
  id: string;        // `<kind>:<key>`; a record's key is `<collection>/<id>`, a lore entry's `<section>/<id>`, a decision's its dimension
  kind: NodeKind;
  name: string;
  at?: string;       // when it last changed, ISO; absent when the store does not know
  state?: string;    // the store's own word
  text: string;      // one or two sentences on what it is, from its own words; '' when it has none
  unreadable?: true;
}
export interface NetEdge { from: string; to: string; how: EdgeHow; why: string }
export type EdgeHow = 'links' | 'uses-file' | 'governed-by' | 'decided-by' | 'told-in' | 'belongs-to' | 'speaks-of';
export interface GameNet { nodes: NetNode[]; edges: NetEdge[]; lost: { from: string; to: string; why: string }[] }
```

**An edge points from what depends to what it depends on.** A sword that links to its smith depends on the smith: when the smith
changes, the sword is to be looked at. Where the edges come from:

| `how` | From | To |
|---|---|---|
| `links` | a record | what each of its `links` leads to (the one rule of `read/linkTargets.ts`); `why` is the writer's |
| `uses-file` | a record | the asset with the path of one of its `files`, its `image` or a part's `proof` |
| `governed-by` | each record a design rule applies to | the rule ([design-rules.md](design-rules.md)) |
| `decided-by` | a rule with `from` (a decision's dimension, a new optional field of a rule) | that decision; a problem to the decision of its dimension |
| `told-in` | a character, quest or act | the lore entry of the same id or name, and a lore entry to every entry its own fields name |
| `belongs-to` | a quest to its act; a character to the acts it is in; an achievement to the quest or record it names | |
| `speaks-of` | a record, quest or lore entry | anything whose whole name stands in its text as whole words, in any case. For records this includes strings nested in `data`. A shared name adds a hint to each matching node and the reason says the name is shared. A unique name must have at least five characters and have no existing direct edge for the pair |

Letters, combining marks, numbers and underscores are part of a word. For example, a standalone सरकार can
produce a hint, while सरकारी contains the same letters within a longer word.

An unresolved link goes in `lost`. An unreadable record is a node with no edges from it. Nodes and edges
come in a stable order. A quest backed by a game record keeps the record id and accepts its quest id as an alias. The net of 10,000 records with 5 links each is built in under 3 seconds, and kept as the other
reads are (`perRead`, `keep.ts`), so a write to another game or to a table it does not read costs nothing.

## 2. What it affects (`src/lib/game-net/affects.ts`, pure)

`affects(net: GameNet, start: readonly string[], opts?: { depth?: number; most?: number }): { affected: Affected[]; more: number; unknown: string[] }`
walks the edges backwards from the start, `depth` 3 and `most` 200 when left out, and gives the nearest first, each as
`Affected = { node: string; steps: number; way: { to: string; how: EdgeHow; why: string }[]; sure: boolean }`. A start is not among them.
`more` is how many it did not show.

- `way` is the shortest way back to a start; of two equally short ones, the one without `speaks-of`, then the first in order.
- `sure` is false when every shortest way uses `speaks-of`: a name in a text is a hint, not a link.
- `governed-by` is never walked backwards from a rule to its records and on from there to further rules: a rule that applies
  to 500 records would make everything affect everything. From a rule its records are reached, and the walk ends there.
- A start that is not in the net is named in `unknown`. Circles end.

## 3. Asking it

- `GET /api/games/[gameId]/net/affects?of=<node>[&of=...][&depth=1..6]`: `{ gameId, of, affected, more, unknown }`. No `of`, or a
  `depth` outside its range, is 400, a game that is not there 404. A node may also be written as a record's `collection/id`.
- `GET /api/games/[gameId]/net/node?id=<node>`: the node, what it stands on and what stands on it, one step each, with page links and any unresolved references. Repeat `id` to receive those answers in a `nodes` array.
- The answers of `setRecords`, `changeRecords`, `removeRecords`, `writeDecision` and `changeLore` say `affects: { count, sure, first: [up to 8 names with their ids] }`
  when what they changed has something standing on it and impact can be read. An answer without a change says nothing.

## 4. What may no longer be true (`src/lib/game-net/stale.ts`; table `gs_looked`)

A node **may be out of date** when something it depends on by one sure edge changed after the node itself changed and
after somebody last looked at it. `speaks-of`, `governed-by` and `uses-file` do not count: rules are checked, and files have
their own mark ([project-status.md](project-status.md), "Changed since it was checked").

- `stale(net: GameNet, looked: Readonly<Record<string, string>>): { stale: Stale[]; notKnown: number }`, where `looked` gives the time of the last
  look by node and `Stale = { node: string; since: string; because: { node: string; at: string; why: string }[] }`. `since` is the time of the earliest change
  it was not looked at for; the oldest stands first. Unknown times are never judged: `notKnown` counts the nodes with a sure edge
  where either time is missing.
- `op: "looked"` `{ nodes: string[] (1 to 200), note?, by? }` on `status/write` says that somebody looked and it still holds. It writes
  `gs_looked (game_id, node, at, by, note)` and one `net-looked` history line. The owner uses the browser page token. An unknown node is 404 and nothing is written.
- `GET /api/games/[gameId]/net/stale?[kind=][&limit=]`: the list, `notKnown` and `more`. Use `offset` to read another page.

## 5. The brief (`src/lib/game-net/brief.ts`)

`GET /api/games/[gameId]/brief?task=<words>[&about=<node>...][&tokens=500..20000]` answers what an agent should know before it starts, as
Markdown in `text`, within the size (`tokens`, 4000 when left out, counted as characters divided by 4 and never exceeded).

1. **What it is about.** `about`, else the nodes whose names stand in the task, else those whose words match it best
   (`matched: "named" | "words" | "none"` says which). With `none` the brief is the game's: pitch, phase, the settled decisions, what is next.
2. The brief starts with the nodes in full, then the applicable `must` rules with broken rules first, then canon for the selected nodes
   with fixed canon first. It continues with settled decisions, what stands on the nodes, what they stand on, what may be out of date,
   open problems of the same dimension, how each part must be proven, and the lore they are told in, within the size limit.
3. **Nothing is left out silently.** Each part that was cut ends with how many more there are and the call that gives them, and the
   answer has `left: { part, count, ask }[]`. A node is cut between sentences, never in the middle of one.
4. The same facts and the same question give the same brief, byte for byte. A brief never holds a path of the computer outside the
   game's folder, and marks what an agent only reported as reported.

`op: "report"` `{ title, made: { node?, files?, says }[] (1 to 50), task?, by? }` is the other end: one call at the end of a task. It logs the work
(`gs_work`, state `done`), and answers what the agent must still look at: `{ affects, rulesBroken, notProven, stale }`, each limited to what this
work touched. It refuses nothing because of them; the owner sees them in the Hall under work history.

## 6. The agent's side (`tools/pof-mcp`)

- `poof_net_get { gameId, of?, node?, stale? }` and `poof_brief_get { gameId, task, about?, tokens? }`, thin calls to the routes.
- `poof_status_write` names `looked` and `report`; `poof_status_guide { topic: "net" }` says: ask for the brief before a task, look at `affects` before
  a change, report at the end. The instructions of the server say so in at most three sentences.

## 7. The pages

- **A record's page, a quest's and a decision's** show "Stands on" and "What stands on it", nearest first, each with its reason and a door.
  Hints from a name are apart from links and say what they are.
- **A place of its own, "What may be out of date"**, is reached from the Floor Plan and from Find: the list, why each stands there, a door
  to both sides. The owner can say "Still true", which is `looked` by the owner.
- **The brief can be read**: on a record's page "What an agent is told" opens the brief for this record, as text, with its size.
- Loading, empty and failed are told apart; a list of 2,000 stays quick; every door works with the keyboard.
