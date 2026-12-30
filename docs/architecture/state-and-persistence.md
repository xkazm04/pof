# Where data is kept

Poof keeps what it is told about a game in one SQLite file, and media beside it. The browser keeps conveniences, never the
record.

## The database

`~/.pof/pof.db`, or the path in `POF_DB_PATH`. `getDb()` (`src/lib/db.ts`) is the only place that opens it for the app;
`src/__tests__/lib/db-containment.test.ts` holds that. It opens in WAL mode (and warns when SQLite applied another), flushes every commit to the disk (`synchronous = FULL`: an answer the
page called saved survives a power cut), switches foreign keys on,
and publishes the connection only after every statement of the start has succeeded, so a failed start is tried again.

Each module creates its own tables on first use, through `tablesOf(ensure)` (`src/lib/db-tables.ts`): it runs `ensure` once for every
connection, and again when its first run was inside a transaction, because a rollback takes new tables with it.

| Tables | Owner |
|---|---|
| `gs_meta`, `gs_decisions`, `gs_problems`, `gs_evidence`, `gs_quest_evidence`, `gs_assets`, `gs_history`, `gs_inbox`, `gs_views`, `gs_production`, `gs_work`, `gs_task_reports` (completed-task details and findings), `gs_thoughts`, `gs_thought_parts`, `gs_floor_structure`, `gs_lore`, `gs_looked` (last review per game and node), `gs_net_times` (lore and production entry dates), `gs_survey`, `gs_collections`, `gs_records`, `gs_record_history` (record revisions and edit history), `gs_rules` (see [Design rules](design-rules.md)), `gs_combat` (one pointer per combat test: title, result file, note, who recorded it; the numbers are read from the file by `src/lib/floor/read/combat/`) | the status of a game ([project-status.md](project-status.md), [dispatch.md](dispatch.md)): `src/lib/game-status/statusDb.ts` |
| `studio_*`, `council_*` | [decision-studio.md](decision-studio.md): `src/lib/decision-studio/studioDb.ts`, `src/lib/council/councilDb.ts` |
| `gs_record_origins` | Carried-over record baselines and source addresses. The record's public origin is part of its body in `gs_records`. [Series](series.md#5-work-that-carries-over-srclibseriestakeoverts) |
| `gs_series`, `gs_series_parts`, `gs_canon`, `gs_carry`, `gs_canon_proposals`, `gs_series_revisions` | Series membership, canon, stands, owner proposals and proposal revisions. Tables in `src/lib/series/seriesDb.ts`. [Series](series.md) |
| `gs_series_rules`, `gs_rule_departures` | Inherited design rules and their per-game departures ([Series](series.md)). Tables in `src/lib/game-status/statusDb.ts`, reads and writes in `src/lib/series/seriesRules.ts`. |
| `voice_*` | the Voice page: `src/lib/voice/voice-db.ts`, `castingDb.ts` (`voice_cast_requests`: the owner's standing request for voices, one per character, answered when a newer round exists) |
| `story_graphs` | the story map: `src/lib/story/story-db-conn.ts` |
| `registered_games` | [game-workspaces.md](game-workspaces.md): `src/lib/games/registered/registeredDb.ts` |
| `catalog_entities`, `pipeline_artifacts`, `pipeline_artifact_revisions`, `catalog_lifecycle` | the older records of the two built-in games; a registered game keeps its own in `gs_records`. The Floor Plan reads them (`src/lib/records/store.ts`, with `judge_verdicts`). Nothing writes them now |
| `reference_wrappers`, `reference_ingest_runs` | rows read from a reference game's sources by loops that are gone. Nothing reads or writes them |
| `cli_spend`, `cli_spend_budget` | what hidden Claude runs cost: `src/lib/cli-spend-db.ts` |
| `model_policy` | read only: the model of a thought's run ([prompts-and-cli.md](prompts-and-cli.md)) |

`db.ts` creates no table. The 16 it used to create for features that are gone (`settings`, `feature_matrix`, `build_history`,
`session_log` and others: `RETIRED_TABLES`) leave a database at its first start with this version (`src/lib/retired-tables.ts`,
owner, 2026-12-25). A safe copy is made, their rows are written to `<db dir>/archive/removed-tables-<time>.db`, that file is
checked, and only then are they dropped, all under one write lock. When the rows can not be saved the tables stay, the log says
why, and the next start tries again. An older Poof can still open the file: it makes the tables again, empty.

### Changing a table

- **A new column on a module's own table**: `addMissingColumns(db, table, { name: declaration })` (`src/lib/db-tables.ts`). It looks again
  under the write lock, because another process may be adding the same column, and a table with rows gets a safe copy first.
- **A step that rewrites rows of a module's own table**: call `beforeTableChange(db)` once you know there is something to
  change, before the transaction. It keeps the safe copy; all steps of one start share it.
- **Every other test starts from an empty file and cannot see a forgotten one.** `src/__tests__/lib/core-database/older-database.test.ts` upgrades a
  database made of the first shape of every table (`first-shapes.sql` beside it) and compares it with a new one. A new table adds one line
  there, which the test prints; the lines that are there never change.
- **A one-off step in `db.ts`**: raise `SCHEMA_VERSION` and add the step to `upgrade()`. The whole upgrade is one
  IMMEDIATE transaction; whoever waits for the lock finds the work done.
- Never drop a table or a column that holds the owner's rows without an export.

### Rules for reading and writing

- A write that touches several rows is one transaction, and it takes the write lock when it begins: `db.transaction(fn).immediate()`
  (the lint rule `poof/write-lock`). A plain call that reads first loses its write when another process commits in between: SQLite
  refuses it at once, without the busy wait. Slow work (files, git) is done before the transaction opens.
- An event goes out after the commit: a write that changes what the Floor Plan shows publishes `status.changed` for the game
  (`publishStatusChanged`), and one that changed nothing stays quiet. A write inside another transaction says nothing; the outer one does.
- **A JSON column is parsed with a guard** (`readJsonCell` or `storedJson`; the lint rule `poof/json-cell`). A damaged row keeps its
  place in the list by its id, is logged once (`logDamaged`), never empties the page and never reads as better than it is: a voice whose
  take profile is damaged proves no line and starts no paid take. Writing the row again repairs it.
- **An unreadable store is not an empty one**: say so ([floor-plan.md](floor-plan.md), "A store that fails").
- Times are stored as ISO UTC. Days, weeks and months are cut in one named zone by `src/lib/analytics/report-window.ts`, and
  windows are half open, so nothing is counted twice.
- A test never touches the real file ([test-infrastructure.md](test-infrastructure.md)).

## Safe copies

`src/lib/copies` keeps copies of the database in `<db dir>/copies/` (a keeper for the storage sweep). A copy is made by
SQLite itself (the online backup; `VACUUM INTO` where the opening of the database cannot wait), under a temporary name,
checked with `integrity_check` and only then given its name, `pof-<time>-<reason>.db`.

| When | Who |
|---|---|
| shortly after a server start, then once a day, only when the data changed | `startSafeCopies()` (`start.ts`) |
| before an upgrade changes tables that hold something | `copyBeforeChange` (`beforeChange.ts`), called by `getDb()` for the tables of `db.ts` and by `db-tables.ts` for the others; once per connection |
| before a restore, when asked for and again when done | `service.ts`, `apply.ts` |
| on "Copy now" | `POST /api/copies` |

Poof compares the schema and saved table values with the newest copy that passes its check. Changing an answer and
then changing it back between copies leaves the saved values unchanged.

A damaged database gives no copy, so it pushes none out, and an empty one is not kept. Pruning (`prune.ts`) runs only
after a new good copy: it keeps the newest 3, one a day for 7 days, one a week for 4 earlier weeks, 2 of each "before"
kind and the copy with the most rows, and deletes only files with that name pattern in a folder carrying its marker.

A copy is the database only: not `~/.pof/games/`, voice takes, audio or a game's folder. It is on the same drive.

**Restore** (`POST /api/copies/restore`: this computer and the page token) is recorded and done at the **next start**,
before the first open (`apply.ts`, called by `getDb()`). It cannot be done live: other modules hold statements and
table guards on the open handle, and each route bundle may hold a handle of its own. The database, `-wal` and `-shm`
are moved together to `<db dir>/set-aside/<time>/` and never deleted. While another process holds the file nothing is
moved and the request waits; a swap that was cut off is put right at the following start.

A copy made before the owner removed a device still holds it as allowed, so every approval in the restored file ends
(the copy itself is not written) and the devices ask again. Where Poof may not delete in the copies folder (no marker,
another's marker, a link, or `POF_DB_PATH` inside the folder Poof runs from) no restore is taken, a waiting one is
dropped, and the start goes on. The restore's lock stops counting after two minutes, so a process id given to another
program cannot block the starts.

The routes never call `getDb()`. When the Floor Plan cannot be read, the start screen asks `GET /api/copies`; if
SQLite answers `SQLITE_CORRUPT` or `SQLITE_NOTADB` (or its check finds errors) it says the database is damaged and
offers the newest good copy.

**A database that is missing** (`missing.ts`). `getDb()` makes a new one, as on a new computer. Where safe copies exist
Poof has run here before, so it first writes `copies/missing.json` with the newest good copy and sets a leftover `-wal`
and `-shm` aside. While no game of the owner's own is listed, `/` then says the file is missing and offers that copy or
"Start empty" (`POST /api/copies/restore`, `{ startEmpty: true }`: this computer and the page token). A restore or that
choice ends the note; that copy is not pruned while the note stands. A computer whose copies are gone too reads as new.

## Files beside the database

All of these move with `POF_DB_PATH`:

| Folder | What |
|---|---|
| `~/.pof/games/<game>/` | per game, what only helps to manage or make it: concepts, references, captures, clips, Studio rounds and spikes (`explore/`). An asset the game uses is never here, it is in the game's own folder |
| `~/.pof/voice/` | takes and voice samples (`POF_VOICE_DIR`) |
| `~/.pof/audio/` | audio clips of `GET /api/audio-asset` (`POF_AUDIO_DIR`) |
| `~/.pof/dispatch/logs/`, `~/.pof/studio/` | logs of a thought's runs, and the MCP config they start with (`POF_STUDIO_DIR`) |

Outside that folder Poof writes only on an owner's or an agent's explicit request: a fitted recipe and the merge of an approved
thought ([dispatch.md](dispatch.md)), and the Voice export and casting log
([game-workspaces.md](game-workspaces.md)). It reads the rest of a game's folder and never changes it.

## The log file

Warnings and errors of the server are also written to `~/.pof/logs/poof.log` (`logs/` beside the database), one line each
with the time (`src/lib/logFile.ts`, started by `db.ts`). At 5 MB it becomes `poof.log.1`, replacing the older one. It is
off in tests unless one asks (`POF_LOG_FILE=1`), and a failure to write it is ignored. Secrets and the owner's words are
kept out: fields named like a token, cookie, body, prompt, text, note or thought are withheld, tokens and the input a JSON
parser quotes are cut out, the query of an address and stacks are never written. It is not scrubbed further: an error
message is written as the code that raised it wrote it. What Next.js prints by itself (a compile error) is not in it.

## In the browser

There is one Zustand store, `src/stores/gamesListStore.ts`: the list of games, read once per page load and kept when a
later read fails. The Floor Plan's models live in an in-memory cache ([floor-plan.md](floor-plan.md), "What the browser keeps").

| Kept in | What | Code |
|---|---|---|
| `localStorage` | the game opened last, each game's theme for the first paint, the theme switch, what was seen in each room, how a room is shown | `floor/shell/paint.ts`, `floor/plan/seen.ts`, `floor/rooms/model/preference.ts` |
| `sessionStorage` | answers that were typed and not sent: the Hall, casting; `/art` only shows and dismisses old ones | `floor/hall/hallMemory.ts`, `voice/castingDraft.ts`, `art/oldDraft.ts` |
| `sessionStorage` | the Voice page's unsent notes and directions and its open line (`pof:kept-text`, at most 60 entries of 4,000 characters) | `workroom/keptText.ts` |
| `localStorage` | casts not yet saved at the voice provider (`pof:voice-cast-unsaved:<api base>`) | `voice/castUnsaved.tsx` |
| `history.state` | scroll and focus of a place | `floor/rooms/model/listUrl.ts` |

Every one of them may be blocked or empty: the page then starts from the server's record.

## What runs cost

`startExecution` writes one row to `cli_spend` when a run ends: tokens, cost, how it ended and what it was for. A run that resumes
a session reports the cost of the whole session, so the row keeps that total (`session_id`, `session_total_usd`) and its `cost_usd`
is only what the run added. A run that was stopped keeps no total, as the session itself does not. (Rows from before
2026-12-28 hold the reported totals: the later turns of a thought are counted too high there.) The model spend room
of the Floor Plan reads the ledger (`src/lib/floor/read/l1/spend.ts`). Budget periods are UTC days and months
(`src/lib/cli-spend/budgetPreview.ts`). Council runs use the owner's subscriptions and are not in it.
