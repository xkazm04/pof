# Project status: the facts behind the Floor Plan

A game's **project status** is its design decisions, its open problems, the evidence behind them, its own records, its assets, its
production and an append-only history. Poof keeps it in SQLite. The owner's agent writes it, the Floor Plan ([floor-plan.md](floor-plan.md))
shows it, and an owner's click there lands at once and waits in an **inbox** that the agent reads on the owner's next message.

This page covers the data: the contract, the store, the writes, the rules of the snapshot, the routes and the agent's tools.

## Contract and owners

| File | What it holds |
|------|---------------|
| `standard/packages/contracts/src/dimensions.ts` | `pof.dimensions/1`: the 8 areas and 65 decisions (`DEFAULT_DIMENSIONS`), `parseDimensions`, `extendDimensions` (a genre pack adds decisions; a duplicate id is refused), `orderedDimensions`, `DECISION_STATE_LABELS`, `DIMENSION_RENAMES`, `RETIRED_DIMENSIONS`, `currentDimensionId` |
| `standard/packages/contracts/src/status.ts` | `pof.status-snapshot/4` (`StatusSnapshotSchema`, `parseStatusSnapshot`), the inbox item (`InboxItemSchema`, `parseInboxItem`), the views (`ViewBlockSchema`, `ViewItemStateSchema`, `ViewImageRefSchema`, `StatusViewSchema`, `ViewTargetSchema`, `VIEW_ROOM_MAX`, `VIEW_HALL_MAX`), `MilestoneSchema`, every wire enum, `PROBLEM_IMPACT`, `STATUS_RANKING_RULE`, `readinessPct` |
| `src/lib/game-status/statusDb.ts` | the `gs_*` tables on the shared `getDb()` (`getStatusDb`, `ensureStatusTables`, which also runs the upgrades below) |
| `src/lib/game-status/writes.ts` | every write: validated, one transaction each, a history line each |
| `src/lib/game-status/snapshot.ts` | `buildSnapshot(gameId, now)` |
| `src/lib/game-status/proof.ts`, `stamps.ts` | what proves a claim, and what a named file was when it was written ("Proven", "Changed since it was checked", "Changed since it was reported") |
| `src/lib/game-status/events.ts` | the per-game `status.changed` SSE registry |
| `src/lib/game-status/recordShape.ts`, `records.ts` | the game's own records: their shape (client-safe), and the store with its reads and writes (below) |
| `src/lib/game-status/productionWrites.ts`, `floorWrites.ts`, `mediaFacts.ts` | the writes of the production and the metrics, of the plan's structure, lore and maps, and the facts measured from a media file |
| `src/lib/game-status/gate.ts` | the owner-action gate (`x-poof-gate`) over `@/lib/voice/gate` |

Both contract modules are exported from `@pof-std/contracts` and browser-safe.

## A damaged row says so

A stored row that can no longer be read is counted, named and said. It is never dropped silently, the healthy rows are
shown, and it is logged once for each content it had (`src/lib/game-status/damaged.ts`). Writing it again repairs it.
`snapshot.unreadable` lists what is lost (`what`, `id`, `name`, the owner's `words`, the `repair` write), and
`poof_status_get` passes it on. The plan and rooms say it in the note of the area or room (`floor/read/damage.ts`).

| Stored JSON | Damaged, it now |
|---|---|
| `gs_records.body_json` | stays in the list as `unreadable` (tile, room and page agree on the count); the records route marks it; a write replaces it |
| `gs_collections.parts_json` | the room and the snapshot say the list of parts is lost; kept until `setRecords` gives `parts` |
| `gs_production.body_json` | read part by part: healthy parts stay, a lost part is named and kept as stored until written. Lost as a whole: every room it feeds says so, and only a write with acts, characters and inventory repairs it |
| `gs_work` rows, `gs_meta.milestones_json`, `gs_views`, `gs_floor_structure` | named; Vision says it |
| `gs_problems.action_json` | the problem stays; the plan, the Hall and the decision page say its choices are lost |
| `gs_lore` | the Codex says so (as before) |
| `gs_survey` | the environment rooms say so |
| `gs_assets.media_json` | the Asset files room says so |
| `gs_inbox.payload_json` | the inbox route answers `{ unreadable: true }` (as before); the Hall says so |
| thought items, studio option files | the Hall says so on the part or option |
| `story_graphs.json` | logged; the story page falls back to the quest files |

## Data model

| Table | Key | Holds |
|-------|-----|-------|
| `gs_meta` | `game_id` | pitch, genre, engine, phase, launch_at, launch_label, milestones_json (sorted by date), onboarded_at, updated_at. **A game has a status once this row exists**; any write creates it. |
| `gs_decisions` | `game_id, dimension` | state, answer, proposal, reason, source, decided_by, decided_at. A decision with no row is `open`. |
| `gs_problems` | `game_id, id` | kind, dimension, severity, title, detail, cause, owner, action_json (`ProblemAction`), opened_at, status, fixed_at |
| `gs_evidence` | (rows) | dimension, name, run_ref, checked, passed, at, answer, file_path, file_home, file_size, file_mtime, file_hash, file_commit |
| `gs_quest_evidence` | (rows) | quest, name, run_ref, checked, passed, at and the file columns of `gs_evidence`: tests of quests, never a decision's check |
| `gs_assets` | `game_id, id` | name, category, stage, licence, source, tool, model, path, media_json (a media file's facts), home (`game`, `poof`, or null when the file was in neither folder: "Two homes for files"), file_at, file_size, file_mtime, file_hash, file_commit |
| `gs_collections` | `game_id, id` | label, one (the word for one record), plan_group, about, parts_json (the parts every record goes through, in order) |
| `gs_record_history` | `revision` | game, collection, record, writer, time and reason of each record change. The latest revision marks a game-wide record read |
| `gs_records` | `game_id, collection, id` | seq, name, body_json (`RecordBody`), by, created_at, updated_at, removed_at, removed_why. **Removing marks a record, it does not erase it** |
| `gs_combat` | `game_id, id` | title, file (the result file, relative), note, by, created_at, updated_at, removed_at, removed_why ("Combat tests") |
| `gs_history` | autoincrement id | at, who, kind, dimension, from_val, to_val, what. **Append-only**: no code updates or deletes it, and two triggers make the database refuse it. |
| `gs_inbox` | `id` (uuid) | game_id, created_at, kind, dimension, problem_id, payload_json, state, expires_at, settled_at, settled_note, dismissed_at (the owner took a failed click off the list) |
| `gs_views` | `game_id, target` | room_json, hall_json (each a `ViewBlock[]`, or null), by, updated_at. `target` is an area id or a current dimension id. |
| `gs_production` | `game_id` | body_json (`{ acts, characters, inventory, metrics, economy?, achievements? }`, `ProductionSchema` in `@pof-std/contracts` `production.ts`), by, updated_at |
| `gs_work` | `game_id, id` | title, by, state (`planned`/`running`/`paused`/`done`/`failed`), room, note, thought_id, started_at, updated_at, ended_at |
| `gs_thoughts`, `gs_thought_parts` | see [dispatch.md](dispatch.md) | the owner's thoughts and their parts. A thought about one record may name one part of it (`records.part { type, id, name, detail? }`), read from the server's page and refused when it is gone |
| `gs_floor_structure` | `game_id` | body_json (`pof.floor-structure/1`: the agent's override of the plan's derived areas), by, updated_at (`setStructure`) |
| `gs_lore` | `game_id` | body_json (`pof.lore/1`: the story world's coverage), by, updated_at (`setLore`, `changeLore`); it holds the counted document and a read counts it again |
| `gs_survey` | `game_id` | body_json (`pof.survey/1`: top-down zone and arena captures), by, updated_at (`setSurvey`) |

All times are ISO-8601 UTC instants; the UI computes ages. Absent values are omitted keys in every wire shape.

### Old stores and old ids

`ensureStatusTables` runs on every fresh connection and brings an older database up to date; each step does nothing once applied.
It adds missing columns, and moves rows to the current decision ids:

- **Renamed** (`DIMENSION_RENAMES`: the areas Know-how and Production were folded into the eight). Decisions, problems, evidence and
  inbox items move to the new id. When both exist, the row under the new id wins.
- **Retired** (`RETIRED_DIMENSIONS`: `knowhow.framework`, `knowhow.rules`). Their decision rows stay and are ignored; a problem, a
  check or an inbox item on one is shown under its home decision.
- `gs_history` is never touched. The snapshot maps the id of each line when it reads it.

## Wire values

| Field | Values |
|---|---|
| Decision `state` | `open \| asked \| proposed \| confirmed \| locked \| evidenced \| blocked \| na` |
| Dimension `who` | `ask` (the owner answers) `\| propose` (the agent drafts, the owner confirms) `\| derive` (the agent works it out from the game) |
| `decidedBy` | `you \| <person name> \| Claude Code` |
| Problem `severity` | `blocked \| attention` |
| Problem `status` | `open \| fixed` |
| Inbox `kind` | `answer \| decide-for-me \| move \| recheck \| reviewed \| thought \| voice` (`voice`: what the owner did with the game's voices, `VoiceClickSchema`; queued for the registered game bound to the voice store's folder, else `gtai`) |
| Inbox `state` | `pending \| applied \| expired \| failed` |
| Area `status` | `na \| blocked \| attention \| asked \| done \| waiting \| partial` |
| Area id | `vision \| play \| story \| systems \| look \| tech \| ship \| rights` |
| View block `type` | `figure \| text \| facts \| chips \| steps \| checklist \| images \| cards \| bars \| swatches \| progress \| tally` |
| View item `state` | `done \| partial \| todo \| failing \| decided \| missing \| info` |

## The writes

The agent's door is `POST .../status/write` `{ op, ...input }`; every op appends history and publishes `status.changed`
after the commit. A refusal is a `WriteResult` error with a status (400 malformed, 404 missing, 409 conflicts with the
stored state, 500 the store failed) and changes nothing. A dimension outside `DEFAULT_DIMENSIONS` is refused. A renamed id
means its new one (`currentDimensionId`), so `{ dimension: "production.budget" }` writes `ship.budget`; a retired id is
refused with the reason it left.

| `op` | Input | Effect |
|------|-------|--------|
| `writeDecision` | `{ dimension, action, value?, proposal?, reason?, source?, by?, evidence? }` | `action`: `ask` (one decision is asked at a time; the previous one returns to `blocked` when it was, else to `proposed` with a draft, else to the state it was asked from), `propose`, `confirm` (value or the proposal), `change`, `lock`, `na` (reason), `evidence` (`{ name, passed, runRef?, checked? }`; only a settled decision; pass -> `evidenced`, fail -> `confirmed`, a lock stays locked; what it reads as is in "The snapshot rules"), `block` (reason), `reopen`. `source` is kept when omitted. `reason` is kept only while the words it was given for stay: another draft or answer without its own reason has none, by an agent or by the owner; why it was `na` or `blocked` ends with that state. A `locked` decision refuses every action but `evidence` (409). **While an `answer` or `move` click of the owner on the decision is pending**, every action but `evidence` is refused (409) with the click's id and the calls that read and settle it: it may have landed in the middle of the agent's turn, unread. |
| `openProblem` | `{ id?, kind, dimension, severity, title, detail?, cause?, owner?, action?, by? }` | a new open problem (`id` defaults to `p-<8 hex>`; an existing id is 409) |
| `fixProblem` | `{ id, note?, by? }` | open -> fixed |
| `addEvidence` | `{ dimension, name, passed, runRef?, checked?, by? }` | records a check result without moving the decision |
| `addEvidence` | `{ quest, name, passed, runRef?, checked?, by? }` | records a test of a quest the game has, in `gs_quest_evidence` ([floor-plan.md](floor-plan.md)); exactly one of `dimension` and `quest` |
| `setRecords` | `{ collection, label?, one?, group?, about?, parts?, records: [...], by?, reason?, basedOn? }` | declares a collection and adds or updates records in it ("The game's own records"). `label` is required the first time. The answer: `{ added, updated, unchanged, total, notFound? }`. History kind `records-set`, only when something changed |
| `changeRecords` | `{ changes, reason?, by? }` | patches up to 500 records in their current state. Each entry is all or nothing. The answer lists `changed`, `unchanged`, `notMade` and any missing files and affected records |
| `removeRecords` | `{ collection, ids \| all: true, reason, by?, basedOn? }` | takes records out, with the reason; history kind `records-removed` |
| `takeOver` | `{ from: { game, collection, ids \| all: true }, collection?, as?, why?, by? }` | copies record facts into this game and keeps the original address. [Series](series.md) |
| `settleDrift` | `{ collection, id, field, sourceAt, action, why?, by? }` | settles one copied field after its source changes. [Series](series.md) |
| `recordCombat` | `{ id, title, file, note?, by? }` | points the Combat lab at a test's result file ("Combat tests"); the file is read once and refused when missing, in no known format or naming something twice. The answer counts `weapons, enemies, views, measured, stillAlive, notMeasured` and names `recordsNotFound`. History kind `records-set`, only when something changed |
| `removeCombat` | `{ id, reason, by? }` | takes a recorded test away (the row is marked); history kind `records-removed` |
| `importAssets` | `{ assets: [{ id, name, category?, stage?, licence?, source?, tool?, model?, path?, home?, media? }], by? }` | upsert by id; **a field left out stays as it is stored, `null` or an empty text clears it**, so a call about one fact never takes the licence or the source away; a re-import of the same records writes nothing (idempotent). When the file has another content and the call names no `media`, a GIF or a sound is measured again and of any other file the stored `bytes`, `w`, `h`, `frames`, `durationMs`, `strip` and `peaks` go: they were measured of the old file. The answer counts `homes { game, poof, notFound }`; a `home` that contradicts the folder is refused. **Media facts are measured at import** (`mediaFacts.ts` `withMeasuredMedia`, before the write): a GIF's per-frame ms, duration, size and a frame strip (`~/.pof/games/<id>/strips/<path>.strip.png`, `sharp`), an audio file's duration and `PEAK_BUCKETS` (200) peaks (`ffmpeg`). A measured key replaces the agent's; a file Poof cannot read keeps the agent's values and is named in the answer's `mediaFacts.unmeasured` |
| `setMeta` | `{ pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones?, by? }` | sets the given fields; the first write onboards the game. `launchLabel` is 1..60 characters ("Steam Next Fest"); `milestones` is 1..8 `{ label, date: YYYY-MM-DD, done? }`, stored sorted by date (the same set in another order is no change) |
| `setView` | `{ target, room?, hall?, clear?, by? }` | stores a view (below); no page draws one; history kind `view-set` |
| `setProduction` | `{ acts?, characters?, inventory?, metrics?, economy?, achievements?, by? }` | `productionWrites.ts`: each part given replaces that part, the rest is kept. `economy` (`EconomyEntrySchema[]`, up to 60): the economy's items beside its decision cards, each quoting the sentence it is read from (`quote` + `source`), `into`/`from` naming a currency of the list, `value` only when a source states one; `achievements` (`AchievementsPartSchema`): the game's achievements with three stage states each (icon, conditions, implemented) and an optional `proof` file (the answer's `notProven` names those reported built without a readable one), the `basis` sentence per stage and an optional quoted `planned` total; the whole is validated as one (every act a character or item names must exist, ids unique, `{ asset }` portraits and item pictures imported, a group's `kind` one of its room's kinds); the same production again is no change; history kind `production-set`. A story beat, a coverage item and an inventory item take an optional `proof`, as a record's part does; `notProven` lists those reported done without one that stands. Since a part is replaced whole, the answer's `removed` names what the given parts no longer hold, and `basedOn { <part>: mark }` (the mark of `poof_status_get { part }`) refuses a part changed since it was read, 409, nothing written (`productionGuard.ts`). `setView` likewise says which of `room` and `hall` it took away |
| `logWork` | `{ id?, title?, state, room?, note?, by? }` | no `id`: a new run (`w-<8 hex>`, `title` required), `planned` or started; `id`: moves it. `done`/`failed` set `ended_at`. A history line (`work-logged`) when a run starts and when its state changes, never for a note alone |
| `setStructure` | `{ groups, areas, reason, by? }` or `{ clear: true, reason }` | `floorWrites.ts`: the plan's area structure (`pof.floor-structure/1`) replacing the derived default, whole; `clear` returns to the default; history kind `structure-set` |
| `setLore` | the `pof.lore/1` document (the body), `by?` | `loreWrites.ts`: the lore document, whole (the Lore room reads it); history kind `lore-set`. Poof counts it itself (`loreCounts.ts`): sent `counts` and `score` are not used. Refused (`loreChecks.ts`): a done or partial facet without a source, a written event without source and excerpt, a repeated id, a hole about an id in no section. Other ids that lead nowhere are kept and named in `linksNotFound`. A read is never checked, so older lore still reads |
| `changeLore` | `lore: { asOf, <section>?: [entries], remove?: { <section>: [ids] } }`, `by?` | `loreChange.ts`: replaces and adds entries by id, removes the named ones, keeps the rest, in one transaction; same checks and history kind. A fault stored earlier in an entry the call does not send does not stop it. Refuses without stored lore, or when the stored lore can not be read |
| `setSurvey` | `{ items: [...] }` (`pof.survey/1`), `by?` | `floorWrites.ts`: the map captures, whole; every `file` must exist in the game root or `~/.pof/games/<id>/`; history kind `survey-set` |
| `submitPart`, `thoughtProgress`, `setRecipe`, `finishThought` | see [dispatch.md](dispatch.md) | an agent's report on a thought |
| `recordMetric` | `{ id, label?, kind?, value, unit?, target?, better?, device?, note?, at?, by? }` | `productionWrites.ts`: one tech indicator as just measured, stored in the production's `metrics`. A new id needs `label` and `kind` (stack, perf, size, quality); a known id keeps what is not given and its previous numeric value moves into `history` (last `METRIC_HISTORY_MAX` = 30). A history line (`production-set`) only on the first record, when the indicator crosses its target, and when words replace the number so it can not be held against it |
| `departRule` | `{ rule, reason, by? }` | Records a departure for this game from an applicable inherited rule. Use the rule's read ID, `series~<id>`. The rule reads as departed with the recorded reason. |

## The game's own records

A game of any engine keeps what it is made of (items, enemies, weather presets, tracks) in **collections it names itself**. No list of
kinds, engines or genres is assumed. Poof draws one room for each collection and one page for each record.

- **A collection** has an id (a slug), a label (the room's name), a group of the plan, and optionally **parts**: the steps every record goes
  through, in the game's own words ("Concept", "Model", "Prefab").
- **A record** has an id and a name, and optionally category, tags, summary, a picture, files, links to other records, free `data` under the
  game's own names, and the state of each part. A field left out stays, `null` clears it, a part that is given replaces that part.
- **A part's state is what its writer reported**: `done`, `partial`, `todo` or `na`, with a note and `proof` (what shows it). The page says
  who reported it, when, and whether a proof was named. **A part nobody reported on reads unknown**, never missing, and keeps the record from reading done.
- **A link** `{ collection, id, why? }` names a record of the game's own collections, or else a row of a room that has a page
  (`characters`, `acts`, `quests`, `achievements`, `enemies`, `abilities`, `asset-files`, an inventory group, a catalog), by
  its id, its name written as an id, or an asset file's name (`read/linkTargets.ts`). Both pages show it with the reason. A link
  that leads nowhere is stored, named in the write's answer (`linksNotFound`) and shown as not found on the record.
- A collection without parts takes one `state` for the whole record. It has no `proof`, so `done` reads Reported done.
- A part reported `done` whose proof does not stand reads **Reported done** on the Floor Plan, not Done
  ([floor-plan.md](floor-plan.md), "Reported done is a state of its own"). A record whose parts are all done or reported
  reads Reported done when any of them does.
- The same happens to a part whose proof was written again after the report ("Changed since it was reported").
  Reporting the part again takes the file as it is now, with who said it and when; saying the same of the same file changes nothing.
- Limits: 500 records in a call and 200,000 characters for a stored record body.
- To edit an existing record, use `changeRecords`. Give field paths in `set`, excerpts in `text`, and expected values in `was`. Dotted keys can use brackets such as `data["a.b"]`. Numeric segments use the original positions within an entry. Use the entry's `basedOn` or check the containing list with `was` when editing positions from a previous read. Use `link` and `unlink` for references and `tag` and `untag` for tags. The write reads the current record in the same transaction. An entry that fails comes back in `notMade` with its reason and current value.
- Pass the records read's `asOf` as `basedOn` on `setRecords` or `removeRecords`. A conflicting record produces a 409 naming its writer and time, and the whole call rolls back. The guard includes edits with the same `by`. Without the mark, `setRecords` reports recent changes including those by the same name in `changedBefore`. Record writes return a fresh `asOf`.
- A collection whose id is the name of a room that another source already fills gets a room beside it, `<id>-records`.

Readers: `src/lib/floor/read/ownRecords.ts` and its three layers ([floor-plan.md](floor-plan.md)). The stored catalogs of the two
built-in games are another, older store (`src/lib/records/`); a registered game has none.

## Design rules

[Design rules](design-rules.md) keep design agreements beside the records they govern. `setRules { rules, by? }` adds or
replaces rules in one write and reports the states found for that batch. `removeRules { ids, reason, by? }` retires rules
together. Both write to `gs_rules` and record changed batches in history as `rules-set` or `rules-removed`.

The application checks the current records on each read. A broken rule is shown in Design rules and on the relevant
record pages. The turn read carries `brokenMustRules` when any required rule is broken.

## Combat tests

How long each weapon takes to kill each enemy, **as the game itself measured it**. Poof never calculates a time to kill and no number is
typed into a call: an agent hands over a result file (`recordCombat`), Poof keeps the pointer and reads the file from the game's folder (or
`~/.pof/games/<id>/`) on every read. Code: `src/lib/game-status/combat.ts`, `src/lib/floor/read/combat/`, the model
`src/lib/floor/model/combat.ts`.

- **Formats** (`read/combat/format.ts`). `pof.combat/1`, any engine: `{ format, ranAt?, limitSeconds?, middle?, weapons: [{ id, name?,
  record? }], enemies: [...], cells: [{ weapon, enemy, from?, seconds, runs? }] }`. `gtai.ttk/1`: `rows` of weapon, kind, face, median_s,
  n; `rows_off` (the same test with a rule switched off) is left out and the result's note says so. `seconds` (or `median_s`) `null` = the
  enemy was still alive when the time ran out; a pair that is not in the file was not measured; the three never merge. At most 200 weapons,
  200 enemies, 4 sides, 8 MB.
- **A game whose files Poof reads itself** needs no call: the grid is the file its enemy register names for the `ttk_band` check. Its arena
  telemetry (every session) and station files are the other test runs and the test arena. A count of 0 that means nothing of the kind was
  tried is left out; a delay counted in game ticks is shown in milliseconds or not at all.
- **Names and pages**: `record: "<collection>/<id>"`; without it, the one weapon or enemy whose id or name fits (the game's tables and
  inventory first, then collections about weapons or enemies). Matching folds case and punctuation while retaining letters
  and numbers across scripts. Two that fit: the name only.
- **Dates**: `ranAt` from the file, else the commit that last changed the file, else `null`. Never the time of the copy on this disk. A file
  that differs from its commit, an untracked one and a shallow clone are not dated (`read/combat/history.ts`, read-only git). The route
  asks git for all its files before the read, without holding the server (`read/combat/prime.ts`, `gitAsk.ts`), and keeps each answer
  while the file and the history are as they were.
- **Older**: the weapon or enemy tables changed after the test ran. Where that can not be judged, nothing is claimed; a changed record
  claims nothing, since a record does not say whether its change could move a number. `unmeasured` names what the game has now and the test did not include.

- **Before and after.** A run after a change to the game is a new file under a new id, never the old file rewritten: only then can the
  Combat lab say what became faster or slower ([floor-plan.md](floor-plan.md), "Two test runs are compared"). Pairs are matched by id.
  The page's request for a new run (`askAgain`, beside the warning that the numbers may be old and the names nobody measured) asks for it.
- **What agents are told.** `poof_status_guide { topic: "combat" }` is the format with an example the writer takes
  (`tools/pof-mcp/src/tools/combatGuide.ts`); `poof_status_get { part: "combat" }` answers each test's counts, date, what may be old and
  what was not measured, and with `id` one weapon's or enemy's row, never the grid. `part: "rooms"` adds `readFromGame`: of quests,
  enemies and abilities, the rooms Poof fills from the game's own files (none for most games, and then the agent records them).
- **A table that can not be read** keeps its room on the Floor Plan (Enemies, Abilities), which says so; a weapon page says it too.

## Proven

The writer's word proves nothing: a claim is **proven** only while it names a file that `places.ts` resolves in one of
the game's two homes, and **the file proves only what it says**. It is derived on every read (`proof.ts` `unprovenReasons` and `partProof`, over
`src/lib/floor/read/proofFile.ts` and `evidenceGap` in `src/lib/games/evidence/readEvidence.ts`), so old rows are treated the same and a file that comes back counts again.
Everything else stays recorded and reads as **reported**, with its reason: `names no file`, or
`the file is not there: <path>`. The write still succeeds and its answer says what is missing (`notProven`). A file that is named and there can be opened from the page
it is named on, as text, a picture, a video, a model or a sound ([floor-plan.md](floor-plan.md), "Open the proof").

| Claim | Where the file is named | How it reads without one |
|---|---|---|
| a decision's passing check | `runRef`, a **check file that shows the pass** (below; one among the passing checks of the present answer is enough) | the decision reads `confirmed` |
| a test that played a quest | `runRef`, the same | "Played in the game" reads Reported done |
| a record's part reported `done` | `proof`, still what it was when it was reported; any work, not empty | it reads Reported done; `reported.proven` is false, and its words say why |
| a story beat, a character's coverage item or an inventory item reported `done` | `proof` (`setProduction`) | it reads Reported done with the sentence that says why ([floor-plan.md](floor-plan.md)); the write's `notProven` names it |
| an achievement | `implemented` done and `proof` names a readable file (`achievementProof`) | counted as reported built; its room shows Implemented as Reported done with the reason, the plan area reads measured only when all are proven |

**A check file shows a pass** when all of this holds; else the reason stands in `unproven` and `notProven`:

| The file | Else the reason says |
|---|---|
| holds something (not blank, `{}` or `[]`) | `is empty, so it shows nothing` |
| is `pof.evidence/1` (or the older Godot form), whole, at most 1 MiB, and names this game | `is not a check file Poof can read (pof.evidence/1): <what is wrong>`, or `is too large to be a check file` |
| says pass and counts no failure | `says itself that the check failed` |
| gives `counts`, with at least one passed (what was skipped was not checked) | `does not say what it counted` or `counted nothing`, `so it shows no pass` |
| names the commit the game was at when the check was recorded | `ran on commit <a>, and the game was at <b> when it was recorded` |

- The commit is the one kept with the check (`file_commit`). A check from before it was kept is held against the commit the
  game is at now. When neither is known (a game without git), nothing is proven. Later commits do not withdraw a proof.
- A file that says its check failed stands against the decision, whatever else passed.
- A log, a page or a picture no longer proves a decision or a quest: the check stays recorded and reads as reported.
- **A claim of done** (the other rows of the table above) may name any work, which is there to be looked at and is not judged.
  An empty file shows nothing, however many blanks are in it, and a check file is held to the rules above under any name: a `.json` that
  names an evidence format, or any file that opens as an object and does. Only a record's
  part keeps its commit: for a story beat, a character, an inventory item or an achievement a check file has to name the commit the game is at now.

Planted false proofs of each kind are tests (`proven-needs-file.test.ts`). Who made a result and who checked it is not kept yet.

A reference may carry a line, a range or an anchor (`a.json:12`, `a.md#part`, `test_x.py::case`), stand inside a
sentence, or be an absolute path inside one of the two homes. A URL or a command line is not a file. A word with no
`/` and no extension counts only when it is the whole reference.

Readiness, the areas (rooms and tiles), the Hall and the decision page all read the snapshot's state, so they count
one thing (`proven-needs-file.test.ts`).

**The proof can be opened where it is claimed** through one control (`l2/proof/ProofButton.tsx`), fed by the file the
reader carried (`read/proof/open.ts`): record pages, the chosen beat on the map of an act, and in the Hall a failed check that names a report
(`operations[].report`; outside a record the window comes from `l2/proof/ProofHost.tsx`). A page never works out a path.

### A check is about the answer it was recorded for

A check's row keeps the answer that stood then (`gs_evidence.answer`). After another answer, by an agent or by the
owner, the old pass stays in the list, marked as run before the wording changed, and no longer proves the decision:
`unproven` says `The check "<name>" passed for an earlier answer.`, also on a confirmed decision, so what is left to do
names it. When the earlier answer comes back, its check counts again. A check recorded while no answer stood, or while a
draft waited beside one, keeps an empty text and proves no answer that comes later (`passed before this answer was
given`): nobody knows which words were tested. A failing check still counts until it passes. A row from before the column
keeps null and counts as it did. The row says what stood when the check was **written**, not what was tested: an owner's
answer that lands while a check runs is taken for the one it was about.

## Changed since it was checked

When a check or an asset names a file Poof can read, the write stores what the file was: its path and home, size,
modified time, SHA-256 and the game's commit (`file_*` columns, all nullable; read-only `git rev-parse HEAD`, never
fatal; a check keeps the commit for a file in either home, an asset only for one in the game). The files are read and hashed **before** the write's transaction opens (`stamps.ts`). On every read
(`src/lib/floor/read/fingerprint.ts`):

| The file now | Answer |
|---|---|
| same size and modified time | `unchanged`, without reading it |
| another size | `changed` |
| same size, another time | hashed: `unchanged` or `changed` |
| not there | `missing` |
| over 64 MiB with another time | `too-large` ("too large to compare") |
| no print stored (a row from before), or over the read's hashing budget (128 MiB) | `not-known`, never `unchanged` |

It is a second answer beside `passed`, never a new verdict: the stored result does not move. A passing check whose file
changed or is gone no longer speaks for the current file, so the decision does not read as proven until a check of that
name runs again. An asset's change is only a mark (the Asset files room, "Since import", and a record page's file
list). Importing the asset again takes the file as it is now. Hashes are kept in memory by path, size and time, and a
server cache is dropped when a file's size or time changes (`deps.ts`). A file rewritten with the same size and time is
not noticed.

## Changed since it was reported

A record's part reported `done` keeps the same print of its proof (`print` in the stored part: path, home, size, modified
time, SHA-256 and the game's commit), taken before the write's transaction by `stamps.ts` `stampProofs`; a writer can not send one. The table
above decides on every read. `changed` and `missing` end the proof: the part reads Reported done on the tile, in the room
and on its page, with `X changed since it was reported: ...`, and `poof_records_get` lists it in `notProven`. A
`too-large` or `not-known` answer does not. Nothing stored moves, so a file put back as it was counts again.

- A proof that every test run writes again (one report for the whole game) ends all it proves with each run that comes out
  different. That is meant: nobody has looked at the new report yet. A file of its own per run keeps standing.
- A part from before prints were kept has none and reads as it did, until it is reported again.
- Not covered: story beats, coverage and inventory items, and achievements. `setProduction` replaces a whole part, so it
  can not tell an item that was reported again from one that was only written back.

## Slow measuring

A page read never waits for `ffmpeg` or for a search of the game's files. It asks `floor/read/measuring.ts`, which
answers with what is known (`known`, `cannot` or `measuring`) and runs the rest outside the request: two jobs at a
time, one per file however many readers ask, each with a time limit; `stopMeasuring()` ends them. Three reads use it:
a sound's length and waveform (`l2/audioMeasure.ts`), the drawings inside a picture (`l2/assetCells.ts`) and the files
that name an asset (`l2/projectFiles.ts filesNaming`). The page says "being measured" or "can not be measured" and
shows no number in its place. When a game's batch is done, `status.changed` is published once (not sooner than 1.5 s
after the first ask, so the page's stream is open) and the open page asks again. An answer built without a measure is
not kept once the measure is in. A file that failed is not tried again until it changes (a search: until the git
index changes). Results are kept in memory by path, size and time, so a restart measures again.

The list of a game's files (`git ls-files`, tens of milliseconds, kept per index) is still read with the page: without
it a page would say a game has no sounds. Tests put their own runner in `floor/read/childRun.ts`.

## Two homes for files

| Home | Folder | What | Rule |
|---|---|---|---|
| `game` | the game's own folder | **an asset the game uses** | always in the game's codebase; Poof only reads it |
| `poof` | `~/.pof/games/<id>/` | what **only helps to manage or make the game**: a concept, a reference, a capture | belongs to Poof; it never ships and the game never reads it |

**The folder that holds a file decides, not a label** (`homeOf`, `src/lib/floor/read/places.ts`). A path is looked for in the game first. A file in
neither folder is named in the answer of the write and shown as not found. Poof never copies a file from one home to the other: when a concept
becomes an asset, the agent puts the finished file into the game. `GET /api/games/<id>/where` names both folders.

**A file that is gone is not counted as there** (`assetsThere.ts`, one rule for every count). An import is `there`,
`gone` (it had a folder and is in neither now), in neither folder (never found), or `not-known` (the game's folder can not
be reached: never called gone). The plan's tile and the asset room count each apart ("5 files, 2 of them are not there
any more"). The snapshot's `assets` keeps `total` as every import, adds `gone`, `inNeither` and `notKnown`, and its
`byStage` and `byCategory` leave out the first two. The Floor Plan's own read builds the snapshot with `files: false`
(it shows none of those figures and looks for the files once itself).

### What Poof can show of a file

One table (`src/lib/floor/mediaKind.ts`) says what a file is by its extension. The media route, the readers and the pages all use it.

| Kind | Formats | On a page |
|---|---|---|
| picture | png, jpg, webp, gif | as it is |
| video | mp4, m4v, webm | a player; small, a still that ffmpeg makes when it is asked for |
| 3D model | glb, gltf with its files, fbx, obj | a viewer that turns, measures and animates it; small, a picture kept with it, or one the browser draws (up to 12 MB) |
| sound | mp3, ogg, wav | a player |
| anything else (`.uasset`, `.blend`, `.prefab`, ...) | | its name, and the preview an agent keeps of it |

**A preview** is a file in Poof's folder at `previews/<the whole path of the file>.<glb, mp4, webm, png, jpg or webp>`, for example
`previews/Content/Props/SM_Lamp.uasset.glb`. A page calls it a preview, gives its date, and says when the file is newer. A picture kept
that way beside a model or a video is what stands for it in a list. A preview never makes a part proven: it only shows. A file that is only
a Git LFS pointer, or over the limit of its kind, says so.

### Views are stored, not drawn

A view is a list of typed blocks (`ViewBlockSchema`: figures, facts, cards, progress and more) for one target: an area, or a decision.
The write, the contract, the history and the snapshot field work, and **no page draws them**: the Floor Plan builds its rooms from the
facts themselves. An agent has no reason to write one today.

## The click -> inbox -> agent loop

1. The page fetches `GET .../status/gate` (browser only) and holds the token.
2. A click posts `POST .../status/actions` with `x-poof-gate: <token>` and `{ kind, dimension? | problemId? | gate?, value?, choice?, draft?, seen? }`, or `{ kind: 'dismiss', inboxId }`.
   `note` may travel with any click but a dismissal: the owner's own words, at most 4000 characters (a longer one is
   refused, never cut). It is stored as `payload.note`, added to the history line, and `poof_inbox` shows it.
   `recordOwnerAction` commits, in **one transaction**: the decision change, an `owner-action` history line, and a
   `pending` inbox item (`expires_at` = now + 7 days). A still-pending item for the same decision (or problem) is
   settled `failed` with the note `superseded`, so exactly one click per target waits.
   - `answer` + dimension + `value`: the owner's answer, `confirmed` (a locked decision stays locked), decided by `you`.
   - `answer` + problemId + `choice`: one of the problem's `action.choices` labels; the problem itself is unchanged.
     An ask without choices takes `value` instead: the owner's answer in their own words (`payload.value`).
   - `recheck` / `reviewed` + `gate` (`evidence-<row>` or `judge-<catalog>`, the tail of the check's Hall id): the
     owner's answer to a failed check. The stored result never changes. The item's `payload.gate` names the check, a
     newer click on the same check replaces a pending one, and an answer on its decision does not. Refused 409 when
     that check (same name) has a newer result (`seen` = the judged time the page showed). In the Hall a recheck is with the agent
     until it is settled, then the check waits for the owner again; a review closes it until a newer failure.
     The Hall's list asks for all stale reviews at once (after a dialog that names them): one `recheck` for each.
     `poof_inbox` phrases both for the agent.
   - `decide-for-me`: with a proposal, the proposal is confirmed (decided by `Claude Code`); without one, only the inbox item,
     and the Hall keeps the question with the agent while that item is pending.
   - `move` + dimension + `value` in `open | confirmed | locked | na`: the owner moves the decision. Confirming a
     proposed decision makes its draft the answer, also when an earlier answer is still stored. Hall's Confirm draft
     sends the text the owner read in `draft`, up to 4,000 characters. If the stored proposal is different or missing,
     the click is refused (409) and the decision and inbox stay as they were.
   - Kind `thought` is not a click the page posts: Poof queues it when the owner moves a thought their own session
     works (payload `{ thoughtId, event, applied, note? }`, [dispatch.md](dispatch.md) "A session thought"). One pending
     item per thought; it never replaces a decision or problem click, nor one of another thought. An ack `applied` only
     says it was read.
3. `status.changed` reaches the page over SSE; it re-reads the snapshot.
4. On the owner's next chat message the agent reads `GET .../status/inbox?state=pending`, acts, and settles each item
   with `POST .../status/inbox/ack` `{ id, state: applied | failed, note }`. An item that is already settled is never
   overwritten: 409 `already settled by <the agent | a newer click | expiry>: ...`.
   A `failed` item stays in the Hall until the owner has dealt with it: a later click on the same problem, decision or
   check (derived when read; the stored row and the agent's reason are never overwritten), or `dismiss` + `inboxId`,
   which sets `dismissed_at`, adds a history line and makes no inbox item. Only a failed item of that game can be
   dismissed (404 unknown, 409 another state); a second dismissal changes nothing.
5. `expireInbox(now)` is a **write**: overdue pending items become `expired` with a history line. The snapshot, the
   inbox list and every ack run it first, so an expired click can never be acked back to life. An expired `thought`
   item that no agent acted on since also moves its thought to `interrupted`, in the same transaction. Net and brief
   reads use a snapshot that skips inbox expiry.

## The snapshot rules

`buildSnapshot(gameId, now)`:

- **Effective state** (derived, never stored): an open `blocked` problem shows its decision as `blocked`; any open
  problem on an `evidenced` decision shows it as `confirmed`. Fixing the problem restores it with no second write.
- **A check is its name on its decision** (`proof.ts`), and only its newest result speaks. While the newest result of
  **any** check fails, an `evidenced` decision reads `confirmed`, and `dimensions.<id>.unproven` says which check. A
  check that passes never hides another that fails. It stays a failing gate in the Hall (`evidence-<row>`, the row of
  that result) until the same check passes, the owner marks it reviewed, or the decision is "not needed".
  - **Reviewed** closes the Hall item only. The owner looked, and the check still fails, so the decision stays unproven.
  - The `evidence` action answers the state as it reads (`readsAs` in `proof.ts`, the snapshot's own rule), and `notProven`
    when its pass does not prove the decision: a check that fails or whose file does not show the pass, or a problem on it that is still open;
    its history line is then `evidence-added`, not `proven`. `addEvidence` of a pass answers `notProven` the same way.
- **Proven needs a check file that shows the pass** ("Proven" above). A decision stored `evidenced` with no passing check that names
  one reads `confirmed`, with the reason in `unproven`.
- **Readiness** over the decisions that apply (every state but `na`): settled = confirmed + locked + evidenced,
  proven = evidenced, `pct = readinessPct(settled, proven, total)` = (settled + proven) / (2 x total), rounded half to even.
- **Ranking** of open problems: blocked before attention, then `PROBLEM_IMPACT` by kind (a kind not in the table ranks
  last), then oldest first, then id. The rule string is `ranking`.
- **Dominant**: the rank-1 problem; else the first `asked` decision; else the first `open` decision whose `who` is `ask`,
  in `orderedDimensions` order (area, then project size, then set order). Absent when none.
- **Areas**, first match: `na` (nothing applies), `blocked`, `attention` (an open problem in the area), `asked`, `done`
  (nothing open, proposed or blocked), `waiting` (nothing settled), `partial`.
- `work` is every planned, running and paused run, then the others updated within 7 days, at most 40 in all: finished runs
  never push out one that still goes on.
- `history` is the newest 200 lines; `inbox` is `{ pending, oldestPendingAt?, pendingDimensions?, pendingProblems? }`; `assets` is counted by stage and category.
- **Ids** (`wireDimension`): every dimension read from the store (history lines, problems, evidence, inbox items) is
  shown as its current id: a renamed id as its new one, a retired id as its home. History rows keep the id they were
  written with; only the snapshot maps them, so every line stays a valid `DimensionId` of the set. A problem's `area`
  comes from the current set.
- `views`: one entry per `gs_views` row, keyed by target (`{}` when none). A row whose JSON no longer parses, or no
  longer passes `StatusViewSchema`, is left out of `views` and named in `unreadable`; one whose target left the set is left
  out. Never fatal.
- `meta.launchLabel` and `meta.milestones` (omitted if the stored JSON no longer parses).

## Routes

| Method | Route | Guard | Behaviour |
|---|---|---|---|
| GET | `/api/games/[gameId]/status` | - | the snapshot; 404 envelope when the game has no status |
| GET | `/api/games/[gameId]/status/stream?after=<seq>` | - | SSE: `{ type: 'status.changed', gameId, at, seq }` frames with `id:`, a heartbeat every `UI_TIMEOUTS.sseKeepalive` |
| GET | `/api/games/[gameId]/status/gate` | browser fetch | `{ token, expiresAt }` (10 min) |
| POST | `/api/games/[gameId]/status/actions` | browser fetch + `x-poof-gate` | `recordOwnerAction`; `{ inboxId, snapshotAt, supersededId? }` |
| POST | `/api/games/[gameId]/status/write` | `requireOperator`; the game resolves (`resolveGame`) | `{ op, ... }` as above |
| GET | `/api/games/[gameId]/status/inbox?state=pending` | `requireOperator` | `{ items, studio, hasStatus }`, oldest first: `items` the clicks and thoughts (a Studio pick carries `payload.pick`; a question ended with several kept is one item whose `payload.pick.kept` lists every option with its files), `studio` the requests and notices ([decision-studio.md](decision-studio.md)). Without `state=pending`, the stored items only. An id Poof does not know is refused |
| POST | `/api/games/[gameId]/status/inbox/ack` | `requireOperator` | `{ id, state, note?, by? }`; also settles the `rq-` and `nt-` ids of `studio` |
| GET | `/api/games/[gameId]/thoughts/[id]` | `requireOperator` | `{ thought, brief? }` ([dispatch.md](dispatch.md)) |
| GET | `/api/games/[gameId]/rules` | - | current rules and findings, filterable by state, rule id, or collection and record |
| GET | `/api/games/[gameId]/records` | - | lists collections or pages of records, with `asOf`. `text` searches stored fields and referenced ids. `notText` excludes matches. `whole=1` returns full records and makes text match whole words. Use `ids` for up to 200 known IDs and `id` with `collection` for one complete record. Pass the opaque `next` as `from` with the same filters. The continuation preserves the first page's `asOf` and resumes by position even after removals. Unknown collections return 404. See [many-hands.md](many-hands.md) for search excerpts and page limits. Search pages can hold notices for damaged records. `unreadableCount` gives their total across those pages and `found` counts readable matches. If a record alone exceeds the page budget once response metadata is included, `wholeUnavailable` directs the reader to the single-record call |
| GET | `/api/games/[gameId]/files/media?path=<relative>` | - | one picture, sound, video or 3D model from the game root or `~/.pof/games/<id>/`, Range supported. Limits: 64 MB, a model 128 MB, a video 4 GB. `&w=<width>` answers with a small WebP, of a video with a still of it (404 when none can be made, never the video) (`serveMedia`, `src/lib/floor/read/media.ts`) |
| GET | `/api/games/[gameId]/floor` | - | `FloorL0`: the plan (derived areas + the `setStructure` override, the Hall's figures) |
| GET | `/api/games/[gameId]/floor/l1/[room]` | - | `FloorL1`: one room's collection, or `null` when no source fills it (a missing room is an absence, not a 404) |
| GET | `/api/games/[gameId]/floor/l2` | - | `FloorL2Index`: which L1 rows open which record pages |
| GET | `/api/games/[gameId]/floor/l2/[kind]/[key]` | - | `FloorL2`: one record page, with `mediaFacts` keyed by media path when ingest measured any |
| GET | `/api/games/[gameId]/floor/directory` | - | every indexed row's name and picture, and the room titles, in one read |
| GET | `/api/games/[gameId]/floor/lore` | `written=1`: with who wrote it and when | `FloorLore` from `gs_lore`, or `null`; an agent reads it with `poof_status_get { part: "lore", section?, id? }` |
| GET | `/api/games/[gameId]/floor/story` | | `FloorStory` (the Story map), or `null` when nobody has recorded a quest; an agent reads it with `poof_status_get { part: "story", id?, from? }` |
| GET | `/api/games/[gameId]/floor/combat` | - | `FloorCombat` (the Combat lab, "Combat tests"), or `null` when the game has no test run and no test arena |
| GET | `/api/games/[gameId]/floor/hall` | - | `FloorHall`: decisions, Studio explorations, voice casting, operations, agents |
| GET | `/api/games/[gameId]/floor/theme` | - | the game repo's `pof.theme.json` (`PofTheme`), or `null` (the universal theme) |

All answer the `apiSuccess` / `apiError` envelope, except the media route, whose success is the bytes. That route takes a relative
path only, refuses `..` and an absolute path, and refuses a file whose real path (links followed) is outside its folder.

**Gate limit:** the page token is the Voice room's token (`@/lib/voice/gate` mints one shape for both), so a token
minted for either page passes the other's gate. Both are owner pages behind the same browser-fetch check; the gate stops
the CLI and the agent's tools, not a local process that forges browser headers.

## The agent's side

The owner's own Claude Code session reaches the data plane through pof-mcp's `status` group
(`tools/pof-mcp/src/tools/status.ts`). Every tool is a thin call to one route above; pof-mcp imports no app code.
It mirrors the lists it names (write ops, decision actions, area ids, the game id rule), and
`tools/pof-mcp/src/status.test.ts` fails when a mirror drifts from its source file.

| Tool | Route | What it adds |
|---|---|---|
| `poof_status_guide {topic?}` | none | how to onboard a game and keep it current, as instructions to the agent; the main text holds what every agent needs before a write (at most 2,250 words, a test), `topic` the rest: `lore`, `story`, `combat`, `assets`, `new-game`, `production`, `rules`, `net`, `series` |
| `poof_game_register {root}` | `POST /api/games` | registers the folder holding `pof.game.json` |
| `poof_status_get {gameId, dimension?, state?, area?, part?, id?, from?, thought?}` | `GET .../status` (+ `.../status/inbox` for the turn read); `thought`: `GET .../thoughts/<id>` | with only `gameId` the turn read: `next` (order in `next.ts`), the owner's waiting items in short, every decision by id, unproven claims, open work, what is unreadable, and `brokenMustRules` (the number of broken `must` rules, present when positive); `dimension` one decision in full, `state`/`area` those decisions, `part` problems, work, rooms, or one stored production part in full with its `mark` (`productionParts.ts`), `thought` one thought with its brief |
| `poof_status_write {gameId?, seriesId?, op, ...}` | `POST .../status/write` for `gameId` or `POST /api/series/[id]/write` for `seriesId` | sends the operation to the matching route and passes through its answer |
| `poof_series_get {series?, game?, part?, state?, offset?, drift?}` | `GET /api/series` and its detail, canon and drift routes | finds the series of a game and reads what carries over. [Series](series.md) |
| `poof_rules_get {gameId, state?, rule?, collection?, record?}` | `GET .../rules` | none. Read broken rules after changing records and before reporting work done |
| `poof_records_get {gameId, collection?, id?, ids?, text?, notText?, whole?, from?}` | `GET .../records` | none: the agent reads what is stored before it changes it |
| `poof_inbox {gameId}` | `GET .../status/inbox?state=pending` (+ the snapshot, for names) | each click, request and notice phrased as `said` + `todo`, the owner's note in `said`; never acks |
| `poof_inbox_ack {gameId, id, state, note}` | `POST .../status/inbox/ack` | `note` is required |

The agent only sees a click when it reads the inbox, so the agent can learn about clicks in two ways:

- **Pull.** The guide tells the agent to call `poof_inbox` first on every turn.
- **Push into the next message.** `tools/pof-mcp/hooks/poof-inbox-hook.mjs` is a Claude Code `UserPromptSubmit` hook.
  It finds the game id from `POOF_GAME_ID` or the nearest `pof.game.json` above the session's `cwd`. It reads the
  pending inbox, with a 1.5 s timeout and `x-operator-token` when `POF_OPERATOR_TOKEN` is set. It prints the clicks
  as `additionalContext` and always exits 0.
  - With no clicks, it prints nothing.
  - When Poof is down, it prints one line.
  - It never acks.
  - The owner installs it, only by consent, in the game repo's `.claude/settings.local.json` (`tools/pof-mcp/hooks/README.md`).

## Story holes on the plan

Story holes only the owner can close are no Hall item and are in no count (`read/hall/holes.ts`). The Hall says them in
one line. With nothing queued and holes waiting, the plan's Hall tile does not say "Nothing needs you now": it reads
"0 in your queue" and "3 story holes need you", shortened by measured fit (`plan/hallFit.ts`), and a click opens the Hall.

Lore that is stored and can not be read gives no holes, so the Hall says that instead (`loreUnread` on `FloorHall`): the
same line reads "The lore could not be read" and leads to the Lore room, which explains it, and the plan's tile says the
same with nothing queued.

## Written by agents, on the plan

The Hall and a decision's page show the history lines of a decision (`dimension` set). The rest (lore, records, assets,
the production and the structure, work logged, a quest's test) is in `FloorL0.written` (`read/l0/written.ts`): no line of
the owner or of Poof, the same words by the same writer once with how often, the newest 50 and the count of the older
ones. The plan's changes window holds it as one closed part, "Written by agents" (`plan/changes/written.tsx`). The
browser keeps the number of the newest line that window has shown (`poof.floor.written.1:<game>`), so a new line puts
the quiet line on the plan even when no room changed; a first visit marks nothing.

## Casting a voice, in the Hall and on the Voice page

One rule for both (`components/voice/castingRule.ts`). Cast saves the voice at the provider, so its button and key are
off until that voice was played through: 80 % of the recording has really sounded (a jump to the end does not count).
Iterate and decline are free. A listen in one place counts in the other for this tab. With a voice cast, the voices left
unmarked are sent as declined, and both places say so; with nobody cast, every voice is marked first.

## What the page writes

The Hall writes through three doors, each with a fresh page token under `x-poof-gate`
(`src/lib/floor/hallWrites.ts`): `status/actions` (answer, decide for me, move, a problem's choice, a failed check),
`studio/submit` (pick, own answer, verdicts, another round, set aside) and `studio/handoff`. None has an undo: a later answer replaces
one that still waits. The stale room also writes through `status/write` with that page token when the owner clicks **Still true**.

## Game net writes and reads

`setRecords`, `removeRecords`, `writeDecision` and `changeLore` include `affects` when their change has dependents. It
counts affected nodes and sure routes and gives up to eight names with ids.

`looked { nodes, note?, by? }` records the last review per node in `gs_looked` and appends one `net-looked` history line.
Every node must exist. The owner's **Still true** button uses the Floor Plan page token.

`report { title, made, task?, by? }` logs completed work in `gs_work` and stores its details and findings in `gs_task_reports`. Each made entry has `says` and may have a `node`
and relative `files`. The answer includes impact, broken rules, missing proof and stale entries relevant to the work.
The Hall's work history shows the report and its findings.

`GET .../net/affects`, `.../net/node`, `.../net/stale` and `.../brief` use the API envelope. Agents call them through
`poof_net_get` and `poof_brief_get`. [Game net](game-net.md)
