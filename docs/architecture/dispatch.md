# Thoughts: the owner's directions, worked by an agent

> **The Floor Plan sends a thought, the Hall reviews, resumes and cancels it.** Sending is described in
> [floor-plan.md](floor-plan.md) ("Send a thought"); the routes, the store and the runner are described below.

The owner sends a **thought** (a character, quest, gameplay idea, device or other). It is driven by a **recipe** (data,
`pof.recipe/1`): ordered parts, each ending in the owner's review (`gate: review`) or running on by itself
(`gate: auto`). Its **worker** says who does the work:

| `worker` | Who | Where | The end |
| --- | --- | --- | --- |
| `session` (default) | the owner's own Claude Code session, which can reach their open editor | the game's own folder; no worktree, no thought branch | the session runs the checks, commits and reports (`finishThought`); Poof merges nothing |
| `poof` | a headless run Poof starts ("Runner") | its own worktree and branch | Poof runs the checks and merges ("Apply") |

`worker` is `gs_thoughts.worker`; rows from before it existed are `poof`.

The wire names live in one place, `standard/packages/contracts/src/dispatch.ts` (`RecipeSchema`, `ThoughtSchema`, the
owner-move bodies and the agent-op bodies). The server side is under `src/lib/dispatch/`: `thoughtStore.ts` (the
data, this page), `runner.ts` (Poof's runs), `recipes.ts` (where a recipe comes from), and for a session
`thoughtInbox.ts`, `thoughtUnread.ts`, `sessionBrief.ts` and `sessionFinish.ts`. The runner and the routes call only
the store's functions; only `thoughtStore.ts` and `thoughtUnread.ts` write the thoughts tables.

## Data

Two tables in the status DB (`src/lib/game-status/statusDb.ts`, created by `ensureStatusTables` like every `gs_*`
table), keyed by `game_id`:

| Table | Row | Notes |
| --- | --- | --- |
| `gs_thoughts` | one thought: `id` (`t-<8 hex>`), `kind`, `text`, `title`, `room`, `state`, `part_index`, `reason`, `branch`, `work_run_id`, `created_at`, `updated_at`, `ended_at` | `worker`, `records_json` ("Records handed over"), plus the runner's private columns, never in the snapshot: `fitting` (1 when part 0 is the recipe fit), `recipe_json` (the recipe the thought follows; a fit's stays empty until `setRecipe`), `session_id`, `worktree`, `turns` (agent turns spent on the current part) |
| `gs_thought_parts` | one part: `idx`, `part_id`, `title`, `gate`, `state`, `items_json`, `note`, `updated_at` | `note` is the owner's send-back note |

`gs_work.thought_id` links the two: every thought has exactly
one Daily run entry, created in the same transaction as the thought and moved with it.

Rules the store keeps (`thoughtStore.ts`):

- **Same door rules as every status write** (`writes.ts` `run`): validated first (the contract schemas), one
  transaction, a history line, `status.changed` after the commit. A refusal is `{ ok: false, error, status }` with
  400 (malformed), 404 (no such thought), 409 (conflicts with the stored state) or 500, and changes nothing.
- **Parts come from the recipe.** `createThought` asks `recipes.ts` `gameRecipe(gameId, kind)`. With a game recipe,
  the parts are its parts (first `running`, the rest `todo`) and `room` is the recipe's. With none the thought is a
  **fit**: one part 0 `fit` "Fit the recipe" (gate review, one `text` item `recipe`, "Recipe for this game"), and the
  room is `THOUGHT_KIND_ROOM[kind]`. Approving part 0 of a fit needs the fitted recipe stored (`setRecipe`), saves it
  in the game folder (`saveGameRecipe`; a refusal there refuses the approval) and appends the recipe's parts as
  indices 1..n.
- **Title**: the first eight words of the owner's text (`titleOf`) until the agent gives a better one with
  `submitPart { title }`.
- **The Daily run entry mirrors the thought** (`writeWork` from `productionWrites.ts`, inside the same transaction,
  with its own `work-logged` line skipped): `running` and `applying` -> `running` (note "Working on: <part>",
  "Applying: ..."); `review` ("Waiting for your review: <part>"), `stuck`, `interrupted` -> `paused`; `done` -> `done`; `failed`
  and `cancelled` -> `failed` ("Cancelled by you"). A `thoughtProgress` note lands on the run's note, and the thought's page in the Hall shows it with its age, beside how
  long the part has been worked (`thoughtNow` in `floor/read/hall/operations.ts`).
- **Turns reset** to 0 whenever the thought moves to another part or a part is sent back; each part's budget is its
  `budgetTurns`, else `RECIPE_DEFAULT_BUDGET` (`partBudget`).
- **History** uses the four thought kinds, in the owner's words: `thought-sent` ("Thought sent: ..."), `thought-part`
  ("Part ready for your review: Lore, Art concept (...)", "Part done: ...", "Thought stuck, it needs you: ..."),
  `thought-reviewed` ("You approved ...", "You sent back ...: <note>", "You picked a variant for ..."),
  `thought-ended` ("Thought merged: ...", "Thought failed: ...", "Thought cancelled: ...").
- **An ended thought** (`done`, `failed`, `cancelled`) refuses every further move with a 409. A failed check, commit or
  merge does not end a thought (see Apply).

## Owner moves

Four routes, each HUMAN GATED exactly like `.../status/actions`: a browser fetch carrying the Floor Plan's page token
in `x-poof-gate` (`statusGateRefusal`), else 403. Bodies are validated with the contract schemas. Each calls the store,
then the runner; **a runner refusal never fails the route** (except a cancel, below): the store write stands and the answer carries
`runner: "<why>"`.

| Route | Body | Store | Then the runner |
| --- | --- | --- | --- |
| `POST /api/games/[gameId]/thoughts` | `CreateThoughtBody { kind, text, worker?, records? }` | `createThought` (the game must resolve) | `startThought` |
| `POST .../thoughts/[id]/review` | `ReviewThoughtBody { action, partIndex, note?, itemId?, variantId? }` + `commandsSeen?` | `reviewThought` | on `next` `continue` / `apply`: `continueThought(gameId, id, 'apply' \| 'sent-back' \| 'approved')` |
| `POST .../thoughts/[id]/cancel` | none | `cancelThought` (after the stop) | `stopThought` first (the worktree and branch stay); a merge that has begun is a 409 and nothing changes |
| `POST .../thoughts/[id]/resume` | `{ commandsSeen? }` | only a `stuck` or `interrupted` thought, else 409 | `continueThought(gameId, id, 'resume')` |

Review rules (`reviewThought`): the part must be the thought's current part and in `review`, else 409. The one
exception is `send-back` on a thought stuck in apply (below).
- `approve`: every pick item (one with `variants` or an `explorationId`) must have a `picked` variant first (409). The part becomes
  `approved`; the next part `running` (`next: 'continue'`), or after the last part the thought becomes `applying`
  (`next: 'apply'`).
- `send-back`: a note is required (400). The part becomes `sent-back` with the note, the thought `running`
  (`next: 'continue'`); the agent reruns that part.
- `send-back` after a failed apply: allowed on the last part, `approved`, of a `stuck` thought whose reason is a red or
  timed-out check, a commit failure or a failed merge (`applyStopOf` in `apply.ts` reads it from the reason). The part
  becomes `sent-back`; its `note` holds the owner's note and, under `[Poof] Applying the approved work failed:`, the
  reason, so both reach the agent's next prompt and survive a Resume (too long together for the note's 2000
  characters: 400). Every other stuck reason, and a thought that is `applying`, is refused with a 409 that says so. The
  fixed part comes back for the owner's review, then the apply runs again.
- `pick`: `itemId` + `variantId` (400 without them); the item must exist and carry `variants` (the variant must be one of them, else 400) or an `explorationId`. The variant is
  stored as the item's `picked` (`next: 'wait'`).

Answers: `{ thought, next?, runner? }`.

For a `session` thought the "Then the runner" column does not happen (no `runner` in the answer): the store has queued
the news in the inbox, and Resume sets the thought `running` again, or `applying` when its last part is approved
(`resumeSessionThought`). A `running` or `applying` session thought resumes too once the session has read the last message
(`canTellSessionAgain` in `thoughtPending.ts`: no pending item, or something touched the thought after it was queued), for a session that read one and vanished: its state and
parts stay as they are, `resumed` is queued ("Told your session again: ...") and the history gets a line. With a message
still unread: 409 "your session has not read the last message yet".

## Records handed over

A room's Punchcard has one button, "Hand 40 to an agent": every record the search, the filters and the coverage choice
keep (all pages of them), for the composer to send as `records: { room, filter?, items: [{ id, name? }] }`. It is not
drawn on staged data or in a room with no records.

- **Read again at the door.** `thoughtRecords.ts` `readHandOver` builds the room (`buildL1`) and every id must be one of
  its rows now: an unknown one refuses the whole thought by name, and nothing is recorded. `createThought` refuses a
  body with `records` that were not read this way. Only an id and a fallback name come from the page.
- **Stored as data** (`gs_thoughts.records_json`, `ThoughtRecordsSchema` on the thought): the room and its name, the
  filter in words, each record's id, name and what was open on it at that moment (`recordOpen.ts`), and `report`: which
  write changes these records. A record that can not be read says so instead of naming columns.
- **At most `THOUGHT_RECORDS_MAX` (200)**, refused with the number, never cut. A brief line is 100-200 characters a
  record, and an agent's client stops reading an answer near 80,000 (`resultText.ts`); 500 would not fit.
- **The worker is told** (`recordsBrief.ts`): both briefs list the records as JSON lines, say they are data, that the
  work is these and no others, and how to report:

| `report` | Room | The brief says |
| --- | --- | --- |
| `records` | the game's own collection | `setRecords` with only these ids (nothing else changes), the steps by id |
| `assets` | Asset files | `importAssets` with only these ids, each with its name: a field left out stays, an empty text clears it |
| `inventory`, `characters`, `acts`, `achievements`, `economy` | a part of the production record | `setProduction` replaces that part whole: read it first, change only these, send all of it with `basedOn` |
| `none` | read from the game's files or Poof's stores (quests, dialogue, combat, catalogs) | no status write; name the ids in the thought's items |
| `lore` | Lore, entries and holes | `changeLore` with only these ("An entry of the lore") |

  The inbox item of a session thought carries the same data (`records`), also on every later item, and `poof_inbox`
  passes it on. With a `brief`, `GET .../thoughts/[id]` leaves `records` out of `thought`: the brief has them.
- **The Hall** shows "40 records from Props" and the list with a link to each record's page; one no longer in the
  room is named and not linked (`handedView.ts`, drawn by `floor/thoughts/HandedList.tsx`). One record is one line.

### One record, from its own page

A record page has **Tell an agent about this** in its top line (`floor/l2/TellAbout.tsx`); the `t` shortcut and the
"+" menu used on that page do the same. It opens the composer with that one record, and one press removes it. It is
not drawn on staged data, on a missing record, without a composer on the page, on a design decision (spoken to in the
Hall) or on a page no row opens (the game's graphics page).

- **Which record** (`floor/l2/recordTarget.ts`): a page's `kind:key` is not always its row id (a quest page, an act's
  quest map), so the directory gives the room and row id, and the server reads them as above.
- **Page and step.** For one record the ask may carry `page` and `step` (the `step=` of the address; only pipeline
  pages have one). Both are checked against the record; one it does not have refuses the thought. Without `page`
  (a list of one) the record's first page is stored. `records.page` and `records.step { slug, name }` are the data;
  the brief says the thought is about this record and step and gives the page's address, the inbox item carries the
  same, and the Hall's link leads to the step.
- **A list not yet sent is never replaced silently.** The record page's choice takes its place in the composer, and
  the list stays beside it, named, with one press to make the thought about it instead. Sending the record leaves the
  list waiting, even if its only entry is the record on that page.
- **The page says when a thought about it is open**, with a link to the Hall, only from the Hall the session already
  holds (`source.peek.hall`): no read of its own, so on a page opened straight from a link the line may be absent.
- On a decision page, a problem that needs the owner links to its own entry in the Hall ("Answer in the Hall").

### An entry of the lore

A hole, a character, a place, a faction, a thread or an event of the lore is handed over with the same ask:
`records: { room: "codex", items: [{ id: "<type>:<id>", name? }] }`, type one of `cast`, `place`, `faction`,
`thread`, `event`, `hole` (ids are unique only within a type). When the game has readable lore the server reads the
entry from the stored document (`loreEntries.ts`, `loreHandOver.ts`), never from the page; an entry that is gone refuses
the thought. Without lore, a built-in game's stored `codex` catalog is read as any room.

- **Stored**: the name, what is open on it (missing or started parts in words; for a hole its kind in words),
  `report: "lore"`, and for one entry a `page` `{ kind: type, key: id }`, so the Hall's link is `at=codex/<type>:<id>`.
- **The brief** (`loreBrief.ts`) reads the lore again: the entry, up to four places of the documents, the holes about
  it, the rule for each kind of hole (`lib/floor/loreEntry.ts`, the same rules the Lore room's copied request says) and
  the report: read with `poof_status_get { part: "lore", section, id }`, write `changeLore` with only these entries; a
  settled hole is removed by id. For `open-decision` and `unapproved` holes: write exactly what the owner's words
  settle; otherwise lay out the options and ask. Nothing is marked decided by sending.
- **The Hall** names each entry with what was open when sent and links to it. A hole that is gone reads as closed.
- **The Hall's line about holes** (`read/hall/holes.ts`, `floor/hall/HoleLine.tsx`): open `open-decision` and
  `unapproved` holes, "3 story holes need you", with a link to the Lore room. A hole a live thought is about is said
  apart ("1 more is with your agent"). It is a line, not a Hall item; no holes or no readable lore, no line.
- **`TellLore`** (`floor/thoughts/TellLore.tsx`), mounted by the Lore room: the button, the `t` shortcut and the "+"
  menu for the entry on screen, and a line when a thought about it is open. The composer shows "Hole: <title>" with
  "Remove", and for a hole that needs the owner says that the answer goes to the agent.

### One part of a record

What the owner chose on the page goes along: `part=<type>:<id>` in the address, beside `step=`. It is written by
replacing the history entry (Back still leaves the record), survives a reload, and every move to another record drops it.

- **What can be pointed at** (`lib/floor/parts.ts` `partsOfPage`, read by the page and the server alike): on a diagram a
  box (`node`, its own id), a rule (`rule`, the two boxes it joins, `from>to`; with its words when several join the same
  two) and a check that found a problem (`check`, its key, chosen with "Tell an agent about this check"); on a table
  sheet a row or a card (`partsSheets.ts`); on a production sheet, a game's own record included, a titled block and one
  row or card of it (`partsBlocks.ts`), within the record itself or one step. A kind of page with no list has no parts.
- **A row is named by what it says** (`partKeys.ts`: its label, name or text, in its list), so a reorder or a changed
  value keeps it and a rename loses it. Two rows that say the same get their turn too, and are then checked by name.
- **Choosing** (`floor/l2/PartArea.tsx`): a press or tap on the row, the card or the block's title; links, buttons and
  selected text are left alone, and a row that opens something keeps its link on the name. The area is one Tab stop,
  arrows walk it, Enter chooses, Esc clears before it leaves the step or the page. The choice is named on a line at the
  foot, with "Tell an agent about this row". Changing the step drops it.
- **One part, on one record.** The ask carries `part { type, id, name? }`; the server finds it on the page it builds and
  stores `records.part { type, id, name, detail? }` with its own name. A part that is gone refuses the thought. An id
  that is only a position (two rules alike) is also checked by name.
- **The worker** is told what kind of part it is, its name, how to find it (`detail`) and the page's address with it;
  `poof_inbox` passes it on in `records`. The composer shows it beside the record and can leave it out; the Hall names it
  and its link opens the page with it chosen. A thought or a `pof-mcp` from before the field works as it did.
- A part the address names and the record does not have: the page opens without it and says so.

## A session thought

Poof never starts, resumes, stops or restart-scans anything for it (`runner.ts` refuses it at the door and skips it at
restart). The owner's session learns everything as a click in the inbox (`gs_inbox`, kind `thought`), queued **in the
same transaction** as the thought's change (`thoughtInbox.ts`), so `poof_inbox` and the hook deliver it. Payload
(`ThoughtClickSchema`): `{ thoughtId, event, applied, note? }`.

| `event` | When |
| --- | --- |
| `sent` | the thought is created |
| `approved` | a part is approved and the next one starts |
| `sent-back` | the owner sends the part back; `note` is their words |
| `finish` | the last part is approved; the thought is `applying` |
| `resumed` | Resume |
| `cancelled` | Cancel: the session stops |

- One pending item per thought: a newer one supersedes it. Every item sends the session to the same full brief, built
  from the thought as it is now, so an unread `sent` that was replaced loses nothing. Items of other thoughts and the
  owner's other clicks are not touched. A pick queues nothing; the brief carries it once the part is approved.
- **The brief**: `GET .../thoughts/[id]` (`requireOperator`) answers `{ thought, brief }`
  (`poof_status_get { gameId, thought }`): the owner's words, the approved parts and picks, where the thought stands
  (the part and what it produces, the send-back note, the finish steps, or "stop"), where to work and how to report.
  `buildSessionBrief` in `thoughtBrief.ts`: no worktree, no fence, no turn budget. `submitPart` on an `auto` part
  answers with the next part's `brief` as well.
- **The first of its kind** works the same way: part 0 fits the recipe (`setRecipe`) and the owner reviews it.
- **The ack**: `applied` means only "read" and never changes the thought. `failed` makes a `running` or `applying`
  thought `stuck` with the session's note.
- **Unread**: an item that expires (`INBOX_TTL_MS`) on a `running` or `applying` thought that nothing has touched since
  it was queued makes it `interrupted` ("No session read it within 7 days"), in the expiry's own transaction
  (`thoughtUnread.ts`), so the owner can press Resume.
- **The end** (`finishThought { thoughtId, commit?, checks?, by? }`, `sessionFinish.ts`), only while `applying`:
  - every command of `recipe.apply.gates` is reported in `checks` as `{ command, passed, output? }` (400 names the
    missing ones); a failed one makes the thought `stuck` with a reason that starts like a red gate, so the owner can
    send the last part back;
  - all passed: the commit must exist in the game's repository and be reachable from its current HEAD, looked up with
    read-only git calls, and its committer date must not be before the thought was created (else 409). A game folder that is no git repository names no commit, and the history says so;
  - then `done`. The history says the checks are the session's own report. **Nothing is written as evidence**: the
    agent that made a thing does not mark it proven.

## Agent ops

The agent writes through the status write door (`POST /api/games/[gameId]/status/write`, `requireOperator`), as
four more ops of `STATUS_WRITE_OPS`; pof-mcp's `poof_status_write` mirrors the list (guarded by its test) and passes
them through, and `poof_status_guide` carries a `## Thoughts` section on how to work a thought.

| Op | Body | Effect |
| --- | --- | --- |
| `submitPart` | `{ thoughtId, partIndex, items, title?, by? }` | The current part, in `running` or `sent-back` (else 409). Items must be exactly the recipe part's `produces` ids, with their types (400 names the expected ids). An item that says `picked` is refused (400): only the owner's click picks. A fit's part 0 needs `setRecipe` first (409). A submitted `picked` value is discarded. Gate `review` -> part and thought `review` (`next: 'wait'`); gate `auto` -> part `approved`, next part `running` (`next: 'continue'`). From a session of Poof's own run that outlived a Poof restart, an `auto` part is kept the same way, but the thought stays `interrupted` (`next: 'wait'`): no run is there to start the next part, so the owner's Resume does. |
| `thoughtProgress` | `{ thoughtId, note, by? }` | A heartbeat: the note goes on the Daily run entry. No state change, no history line. |
| `setRecipe` | `{ thoughtId, recipe, by? }` | Only on a fit thought, while part 0 is being worked; the recipe's kind must be the thought's. Stored on the thought until part 0 is approved. |
| `finishThought` | `{ thoughtId, commit?, checks?, by? }` | Only on a `session` thought that is `applying` ("A session thought"). |

`logWork` also takes an optional `thoughtId` (a run linked to a thought keeps it when an update leaves it out).

The runner's own door is `patchThought(gameId, id, { state?, reason?, branch?, sessionId?, worktree?, turns?, partState? })`
(history line on a state change, written by `Poof`), `getRunState` (recipe, session, worktree, turns)
and `listLiveThoughts(gameId?)`.

## Files

`GET /api/games/[gameId]/thoughts/[id]/file?path=` serves a thought's pictures and audio (`.png .jpg .jpeg .webp .gif .mp3 .wav .ogg .m4a`, at most 16 MB) from its worktree until the merge, then from the game folder; for a `session` thought from the game folder, else from Poof's folder for the game. The path must be relative, without `..`, and inside the root after links are followed. The rule is `findThoughtFile` (`thoughtFiles.ts`), used in three places: this route; the Hall's read, which sends each file's stamp so that a picture made again under its old name has a new address (`&v=`) and an open page asks for it; and `handInRefusal` (`handIn.ts`), which answers a `submitPart` 400 when a picture or sound is missing, of another type, too large or outside, or when an item holds nothing. Every such path is named and nothing is stored, so the agent can hand the part in again.

## Snapshot

`buildSnapshot` (`src/lib/game-status/snapshot.ts`) adds `thoughts: readThoughts(gameId, now)`: the live thoughts and
those changed within `THOUGHT_WINDOW_MS` (a week), newest first (`updated_at`), at most `THOUGHT_MAX`; the key is
omitted when there are none. A stored row that no longer parses against `ThoughtSchema` is skipped. Work runs carry
their `thoughtId`. pof-mcp's `poof_status_get` summary lists the live thoughts only (id, kind, title, state, the
current part, the reason), never their items.

## Runner

For `poof` thoughts only. `src/lib/dispatch/runner.ts` runs them; `thoughtWorktree.ts`, `thoughtBrief.ts` and `apply.ts` are its parts.

- **One door.** `startThought` / `continueThought(why)` are the only entry points. The door registers the run
  synchronously (before any await), so a second call for the same thought refuses ("a turn is already running").
  An owner's answer (approve, send back) that arrives while the session that handed the part in is still closing is kept
  on that run and acted on when it ends, so it is never refused or lost. Once that session has given its result it gets 5
  more seconds to close, then what it left running (a server, a watch) is ended: the answer does not wait for it.
  `liveThoughtTurns(gameId?)` counts live runs (an apply counts as one). No cap: each part's `budgetTurns`
  (default `RECIPE_DEFAULT_BUDGET` = 40) is the bound.
- **No tools, no run.** A session without pof-mcp can hand nothing in and would spend its whole budget of turns. So the
  door asks for the built tools (`pofMcpConfigForTurn`) before it makes a worktree or starts a session, and again before
  each turn. Missing: the thought is `stuck`, the reason names the folder and the two commands that build them, the route
  answers it as `runner`, and Resume runs the thought once they are there.
- **Worktree.** `<game root>-wt/thought-<id>` on branch `thought/<id>`, cut from the game's main branch (the
  built-in game's configured `base`, else `main`, else `master`, else the main checkout's branch). Any game: `gameRootFor` covers built-in and
  `pof.game.json` games. A kept branch with no worktree gets one again; an existing worktree is reused.
  It is locked (`git worktree add --lock`) until the checkout, the submodules and the prep files are all in. One found still
  locked so was cut short: no agent worked in it, and it is made again. A failed preparation removes what it left.
- **A turn.** Prepare the worktree, snapshot the fence (`thoughtFence.ts`: the game's main checkout's uncommitted changes and the worktree's branch only; not the Poof repo, which parallel sessions edit, and not the game's HEAD, which other thoughts' merges move), build the brief, spawn with cli-service
  `startExecution`: cwd = worktree, `--resume <sessionId>` after the first turn, the MCP config of `dispatch/pofMcpConfig.ts` (pof-mcp only, the one built in
  this Poof's `tools/pof-mcp`, or in the main checkout when Poof runs from a git worktree; `--strict-mcp-config`), logs in `~/.pof/dispatch/logs` (beside the DB, never in the worktree), model from
  `thoughtModel()` (Opus at medium effort, unless `model_policy` holds another choice). The session id is saved on `init`; `turns + 1` before each spawn.
- **The end of a turn** is the end of its session's process, not its first result. A session that leaves subagents or
  commands in the background gives a result, goes on when they report and gives another; the last one counts. Only then
  the fence is checked and the next turn starts, so a thought never has two sessions in its worktree. The brief tells the
  agent to stop its servers before it ends a turn; one it forgets holds the turn until the owner answers the part, or
  until the run's 100 minutes are over.
- **After a turn.** (A recipe Poof saved in the game folder during the turn is not a breach: `isSavedRecipe`.) Fence breach -> problem `thought-fence` (dimension `ship.agents`) and the thought `stuck` with the
  paths named; but a part already handed in stays in `review`, with what changed as the first item of its card
  (`outsideNote.ts`) and nothing running until the owner answers (approving it is the go-ahead). An answer given while the
  session was still closing was given without knowing, so then the thought is `stuck` as before.
  The session's conversation is gone (Claude Code deletes old ones, and a part can wait for weeks) -> its id is dropped,
  the turn is not counted and a new session starts at once with the whole brief, the approved parts and picks, the
  owner's note, and the advice to look at what the branch holds (`buildThoughtFreshPrompt`).
  A turn that errors or ends without a result -> `stuck` with what the session said (a limit, a refused login), unless the part was already handed in: then it keeps waiting
  for the owner and the error is logged. Else read the thought: part in `review` -> wait; the part
  index moved (an auto part approved inside the turn) -> next part at once, fresh budget; part still
  `running`/`sent-back` -> another turn with a nudge until the budget, then `stuck` "turn budget reached".
- **Brief.** First turn: who the agent is, the owner's words, the recipe, the current part with its `produces`
  (pick n -> n variants as a Decision Studio exploration, explorationId on the item), `thoughtProgress` /
  `submitPart` through `poof_status_write`, subagents for independent items, work and commit only in the worktree.
  No recipe yet: the fit brief (Poof's default recipe as JSON, `setRecipe`, then `submitPart` part 0 with item
  `recipe`). Later turns: the next part, the owner's send-back note, Resume, or the budget nudge. The next part and Resume
  name the approved parts and the variant the owner picked on each (id, label, file); a send-back names the one picked before it.
- **Resume** (`stuck`/`interrupted`): turns reset, part `running`; a thought whose last part is approved re-applies.
- **Apply** (`continueThought(id, 'apply')`, thought `applying`): each `recipe.apply.gates` command runs in the
  worktree through the shell (15 min each). Green: uncommitted worktree changes are committed on the branch (never while
  the worktree has an unfinished merge), then the branch merges into the main branch FROM the main checkout
  (fast-forward when possible, else a merge commit; a conflict is aborted, leaving the checkout as it was) only when that
  checkout is on the main branch with no tracked change. Merged -> `done`, the worktree is removed (every link in
  it is taken out first, at any depth, because git deletes through a junction; one that can not be keeps the worktree. Then
  `git worktree remove --force`, which submodules need), the branch is kept.
- **One merge at a time per game** (`mergeLock.ts`). The look at the main checkout, the merge and a failed merge's
  `merge --abort` run under one lock per real checkout folder, so two thoughts, two game ids of one folder or a second
  Poof on another port or database never merge into it at once. The lock is SQLite's exclusive lock on a file in
  `<temp dir>/poof-merge-locks/`: the system drops it when the holding process ends, so a holder is judged by its
  process, never by age, and no lock is ever taken over or deleted. A thought that waits says "waits for another change
  to be merged first" (its `reason` and its Daily run entry); Stop works while it waits. The checks run side by side and
  are not run again after the wait: a branch behind a moved main branch gets a merge commit, or a conflict that is
  aborted.
- **The commands are read before they run.** `apply.gates` is shell an agent wrote. Where the owner's click leads to it
  (approving the last part or a fitted recipe; resuming, or telling a session again, once the last part is approved:
  `gateClick` in `gateCommands.ts`), the Hall shows every command in full, hidden and direction-changing characters
  written out, with the merge branch (`hall/ApplyCommands.tsx`). The click sends `commandsSeen`, a fingerprint of that
  list; the review and resume routes refuse another one, or none when there are commands (409, nothing approved). What
  a command runs (a game's own script) is not shown.
- **A gate's environment** is the server's without the model and voice provider keys and `POF_OPERATOR_TOKEN`
  (`GATE_STRIP_ENV`, `apply.ts`).
- **An apply that stops** leaves the thought `stuck`, the part `approved`, the branch and worktree kept; Resume runs the
  checks and the merge again. The reason (<= 400 chars) names the step, the tail of what the tool printed and what the
  owner can do: a red or timed-out check, a commit failure, a failed merge (send-back is also open for these three), a
  main checkout that is not clean or not on the main branch, a game folder or worktree that can not be read or opened,
  an old session that can not be stopped, or a crash inside Poof. `failed` is left for what no Resume could get past: the
  thought or its run state is missing, or it has no recipe.
- **One problem per thought** (`thought-apply`, id `thought-apply-<thought id>`) is opened on the first stop and not
  repeated while it is open (marked fixed by hand, the next stop opens `-2`). The merge settles it (`fixProblem`). Its
  detail is the first reason; the thought's `reason` is the current one.
- **Stop** (`stopThought`): aborts the live execution and waits for the run to end; the worktree stays; the route
  cancels in the store. An apply is stopped while its checks run (the running check's processes are ended, nothing is
  merged); once the merge has begun it is refused, so merged work is never called cancelled.
- **Restart.** `instrumentation.ts` calls `markInterruptedThoughts()` once per process: every `running`/`applying`
  `poof` thought with no live run (all games, built-in + registered) -> `interrupted` "Poof restarted while this thought ran".
  A second Poof on the same database leaves a live one alone: a run writes its process on the thought
  (`gs_thoughts.owner`, `thoughtDbOwner.ts`) and renews it every minute. While that process is alive and has renewed
  within 5 minutes, the second Poof does not mark the thought, looks again later, and refuses to start, resume or stop
  it, naming the holder. A dead owner, or a silent one whose process id was given out again, does not count.
  An agent session can outlive Poof, so its process id and start time are stored while it runs (`gs_thoughts.pid`,
  `pid_started_at`). Before a turn, an apply or a cancel, `stopLeftoverProcess` (`leftover.ts`) stops that session,
  also when only the wrapper is gone and the session under it still runs (Windows).
  An id the system has given to another program (it started at another time) is left alone. A session that can not
  be stopped leaves the thought `stuck` with the process id, and refuses the cancel.
- **Old leftovers** (`cleanup.ts`, run at server start after the restart scan, not waited for). For thoughts `done`,
  `failed` or `cancelled` at least 14 days ago (`UI_TIMEOUTS.thoughtKeepEnded`) with no session on record: the worktree
  is removed (`removeThoughtWorktree`; the branch is always kept) only when git says nothing is lost: it is a work
  folder of the game's repository on `thought/<id>`, with no uncommitted or untracked file, no file git ignores (a
  render, an export) outside the folders a tool fills again (`REBUILT`), no unfinished merge, no submodule commit the game does not have and no link below the top that leads out. Any
  other folder stays and is logged with its path and why. A log in `~/.pof/dispatch/logs` is removed when it is a plain
  file there, is Poof's own (its header), names that thought's worktree and was last written 14 days ago or more.
- Honest limits: the fence detects after the turn, it does not prevent; another process changing the game's main
  checkout during a turn reads as a breach too.

## Recipes

A thought follows a **recipe**: data (`pof.recipe/1`, `RecipeSchema` in `standard/packages/contracts/src/dispatch.ts`),
never code. Ordered parts, each listing the items it produces (`text`, `image`, `audio`, `file`, `production`, each
with a one-line `brief`); a part's `gate` is `review` (the run stops for the owner) or `auto` (the next part starts);
the schema refuses a recipe whose last part is not `review`. `pick: n` on an item shows n variants through Decision
Studio. `budgetTurns` bounds a part (default `RECIPE_DEFAULT_BUDGET` = 40). `apply.gates` are shell commands run in the
thought's worktree before the merge.

- **Defaults** ship in `standard/knowhow/recipes/<kind>.json` for `character`, `quest`, `gameplay`, `device`
  (`other` has none: the agent plans it as part 0). They carry `apply.gates: []`; rules in that folder's README.
- **Game recipes** live in `<game root>/poof/recipes/<kind>.json` and win. The game root is `gameRootFor(id)`
  (`POF_GAME_ROOT_<ID>`, a built-in game's engine root, or a registered game's folder).
- `src/lib/dispatch/recipes.ts` (server-only): `defaultRecipe(kind)`, `gameRecipe(gameId, kind)`,
  `recipeFor(gameId, kind)` -> `{ source: 'game' | 'default' | 'none' }`, `saveGameRecipe(gameId, recipe)` (validates,
  `mkdir -p`, pretty JSON, returns the path; an unbound game or a bad recipe is an error naming why),
  `validateRecipe(input)`. Reads never throw: a missing, unparseable, invalid or wrong-kind file reads as `null`
  (logged), so a broken game recipe falls back to the default and is fitted again.
- **First thought of a kind in a game**: part 0 "Fit the recipe": the agent adapts the default to the game's
  tools and formats and fills `apply.gates` with the game's own checks, submitting it with `setRecipe`. Approved, Poof
  calls `saveGameRecipe`; later thoughts of that kind skip the fit.
- Default shapes: character `concept` (review: lore, voice, art concept pick 3) -> `package` (auto: animation set,
  production entry, character sheet, lore impact) -> `final` (review); quest `outline` -> `build` -> `final`;
  gameplay `pitch` -> `spike` -> `final`; device `plan` -> `support` (measured performance via `recordMetric` with
  `device`) -> `final`.
- Tests: `src/__tests__/lib/dispatch/recipes.test.ts`, `standard/packages/knowhow/test/recipes.test.ts`.
