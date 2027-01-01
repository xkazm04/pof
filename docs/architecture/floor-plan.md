# Floor Plan: how it works

The Floor Plan is Poof's start page, for every game (`/`, `/?g=<game>`). It answers three questions:
where does the game stand, what needs the owner, where to go. This page describes the code as it is.
[floorplan-v2-port.md](floorplan-v2-port.md) is the history: the owner's design decisions and the port from the prototype.

| Layer | What it is | Client | Server read model |
|---|---|---|---|
| L0 | the plan: a building, one room per part of the game | `src/components/floor/plan/` | `src/lib/floor/read/l0/` |
| L1 | one room: a list, cards, story acts, decisions or readings | `floor/rooms/` | `read/l1/` |
| L2 | one record, on the Desk | `floor/l2/` | `read/l2/` |
| Lore | the room `codex`, the Stripboard | `floor/lore/` | the game's agent-written lore document |
| Story map | the place `story-map`: one board of every quest | `floor/story/` | `read/story/` |
| Design rules | the room `design-rules` in the Vision group, with counts and a page for every rule | `floor/rules/` | `game-status/rules.ts` |
| Combat lab | the place `combat-lab`: the measured time to kill, weapon by enemy | `floor/combat/` | `read/combat/` |
| Hall | what waits for the owner | `floor/hall/` | `read/hall/` |

The shell (`FloorApp.tsx`, `floor/shell/`) owns the header, the footer, the address and which layer is mounted. Its header is
the only bar of the page.

**A room says what is wrong in it.** Directly under the mast, above whatever the room draws, one band
(`rooms/troubles/`) lists worst first: data that can not be read, failing checks by name, files in neither folder, open
problems by title, and what waits for the owner's answer. Each item with a place links to it (the Hall entry, the damaged
record). It has no rule of its own: loss, failing checks and problems are the plan's (`plan/broken`, `plan/blockers`), and
something waits exactly when the Hall's docket says so (`hall/docket`), so the room reads the Hall with its own data.
Three items show, then "Show more"; with nothing to say there is no band. What it says is left out of the note, footer and
lists below (Sources keeps all of it). A decision card also names its failing check.

**Is a record complete?** For a game's own records the room files each row by the same state its tile counts and its page
shows (`record` on the row): a declared step nobody reported on leaves the record incomplete, also when no record has a
report of that step; the mast still names such a column once. A record that can not be read is incomplete, not unknown:
it is in view by default, first and marked. A collection the store counts and can not read says so, never "0 records".

A room's rail ends in doors: Graphics, and **Combat lab**, when the game has a combat test, in Weapons, Enemies,
Abilities and every room whose records the newest test names; it is read once the room is shown
(`floor/combat/useCombatTest.ts`). Find also lists the Combat lab and the Story map by name, among the rooms, for a game
that has them, so a game with other room names still leads there. A weapon's and an enemy's own page links to its row or column of the newest test
when that test has it (`floor/combat/OnCombatLab.tsx`). `/sim`, where the combat tables once had a page, redirects to the
Combat lab of the game in `?g=`, else to the plan. The other doors (`rooms/model/doors.ts`) are **Story map** (`at=story-map`, from Quests and Story acts; followed in the app, not a page load), **Voice** (from Quests,
Dialogue, Voice lines, Characters) and **Old picture rounds** (from the rooms whose records are pictures); the last two show only
for a game whose plan lists them (`FloorL0.workRooms`, from `src/lib/workroom/workrooms.ts`).

A game in a series has a **Carries over** room. Its three figures count entries kept, against and not said by this part.
The rail opens the series with this part selected. Find also opens individual canon entries. [Series](series.md)

Two rooms have pages of their own. `/voice?g=<game>&from=<place>` (takes to approve, parts to cast; `cast=<character>`
opens the Casting page, an empty `cast=` its picker) is where only the owner may write. `/art?g=<game>&from=<place>` only
shows the old picture rounds; pictures are judged in the Hall. `from` is any place an `at=` can name, so the Hall's casting matter links to
`/voice?...&cast=...` and the way back returns to that matter. `src/components/workroom/` holds what they share: the frame
in the Floor Plan's tokens and the game's own theme. The page token of the human gate and the unsent text there are Voice's. The rooms are
`src/components/voice/` and `src/components/art/`. Their stores and routes are kept under a built-in game's id, so the page
resolves it on the server (`openWorkroom`: a registered `rtai` in the folder of `gtai` reads `gtai`) and says why when a
game has no such room.

A decision carries its provenance (`src/lib/floor/provenance.ts`, drawn by `src/components/floor/provenance/`), on the
Hall's decision card, its Record dialog, an operation's linked decision and the decision page. The **pick stamp** reads
the stored `decided_by`: `You picked`, `Recorded by agent · <tool>` (the stored name is who wrote the line, so an agent
never claims the owner's choice), or `Picker not recorded`. A check is **stale** when it ran before the decision's
wording last changed (`wordingChangedAt` over the append-only `gs_history`: a draft, a changed answer, a confirm or lock
with new words, or "not needed"), or when it was recorded for another answer than the one the decision has now, by an
agent or by the owner; the reader sets `checks[].stale` and `changedAt` on the decision page. The **decision
legend** folds the ladder (Not started, Asked now, Proposed, Confirmed, Locked, Proven) and the two states that are not
rungs (Blocked, Not needed) in the Hall's own words, with the current state marked. A decision that does not read as
proven says why (`unproven`: a failing check, no readable file, a file that does not show the pass, a changed file, a check of an earlier answer).

## Data: one direction

`game sources (status snapshot, stored records, game files) -> read model -> zod schema -> route -> FloorSource -> surface`

- Schemas: `src/lib/floor/model/`. Routes: `src/lib/floor/routes.ts` names them, `/api/games/[gameId]/floor/**` serves them.
- **A game's own records make their own rooms** (`read/ownRecords.ts`; the store: [project-status.md](project-status.md), "The game's own records").
  Each collection is a tile (`l0/ownAreas.ts`), a room whose columns are its parts and the short values of its own data
  (`l1/ownRecords.ts`, `columns` in `model/l1.ts`), and a page of the kind `pipeline` for each record (`l2/ownRecords.ts`). The page says what the writer reported and when, and lists
  each file under its home: in the game, kept by Poof, or not found.
  At Detail such a tile draws what the list holds (`plan/detailContents.ts`, sent by `l0/ownContents.ts`): how far each part
  is over all records, the first 60 records by name, up to 12 pictures and what is lost; the rest is counted. "Of" counts
  only what applies. A list with no drawing of its own wears the first letters of its name (`plan/symbols.ts`); a picture of
  the game's own shows on its tile at Plan when the tile is large, and one kept by Poof only at Detail, named as Poof's.
  The room **Asset files** (`read/assetFiles.ts`) does the same for the imported assets.
- **A read asks the disk once.** Poof's folder for a game is listed with `previews/` first and counted on its own, up to 40,000
  files each (`read/area.ts`); a room says when the list was cut. A read checks its folders once and resolves a file once
  (`read/once.ts`), so its cost grows with files plus folders. Nothing kept that way outlives the read, and it carries what
  it depended on.
- **The older catalogs are stored data too** (`src/lib/records/`). The two built-in games keep records in catalogs (items, enemies, zones, screens, ...),
  in three tables: `catalog_entities` (the record), `pipeline_artifacts` (what each production step made, and its
  result) and `judge_verdicts` (the reviews). `store.ts` is the one reader: a table nobody has made is empty, one that fails
  throws for `storeRead` to say so, a damaged row stays in its list by its id. `catalogs.json` is the vocabulary: 35 catalogs with
  their section, their room on the plan and their ordered step labels; the main field of each step's content is `field`. A
  catalog with rows that the file does not name still gets a room, under its id in words. Nothing in code adds a record: where
  nobody has written a screen's flow, a clip's state machine or a currency's money flows, the page says that.
- **Honest states.** `missing`, `unknown` and `not applicable` are three things. A number with no source is absent, never 0.
  The loot page compares the catalog drop chance with the worked design's recorded normal enemy chance when both are available.
- **A step's reason has one author.** `read/stepReason.ts` words why a production step stands where it does, for rooms and
  records alike. The check's original text stays with the record and is read under Sources only.
- **A name has one author.** `read/recordName.ts` names a catalog row for the room, the record, Browse and Find. Every room opens
  under the plan's own label (`buildL1` passes it on), also after an agent renamed it.
- **A gone picture has one sentence.** `goneCount` (`l0/snapshotAreas.ts`) for the plan, `goneNote` (`l1/pictures.ts`) for the room;
  a row's picture is always `rowPicture`, which falls back to the copy Poof kept.
- **A quest's checks say what is true** (`read/l2/questProduction.ts`, `questVerdictWords.ts`). A check that did not pass
  and was let through by a written reason is never counted as passed: the step says how many passed, which did not and
  the reason, and the page shows it beside what stops a quest. Warnings stand apart from both. The checks' plain names
  are one file, `lib/games/gtai-quest/checkNames.json`, which the council's choosing page reads too. A quest that can not be
  read keeps its row (`unreadable`, "Can not be read", state unknown) and a page that says why and which file to open.
  The page names the copy it shows only when it is not simply the game's: not in the game yet, the copies differ, or one
  can not be read. A council run is not an approval: nothing records one, so no page claims it. Findings are shown one row per cause,
  four and then "and N more", with lines, quests and characters named, never by id (`read/l2/questFindings.ts`). Lines changed after the
  line judge read them are said wherever the checks are.
- **Played in the game** (`read/l2/questPlayed.ts`) is read from what agents record, never from the quest's folder. The
  newest test of the quest (`addEvidence` with `quest`, table `gs_quest_evidence`, `game-status/questEvidence.ts`) speaks
  alone: Done when it passed and its check file shows it, Reported done when nothing shows it, Partial when it did not pass. Its
  own table keeps it out of decisions, their counts and the Hall; a failed quest test is not asked about there. With no
  test, act beats that cite the quest and are all done are a report, some are Partial. An act beat cites a quest beat
  by naming its id in the note (`questCite.ts`), and only when one quest can be meant.
- **Reported done is a state of its own** (`reported`, `states.ts`): finished by its writer's word, and not proven. A claim
  never looks like proof, and finished work never looks half done, so it has neither the check of Done nor the half disc of
  Partial: its mark is a speech bubble with a quote, its piece of a bar is a double line. A record's part, a story beat, an
  item of a character's coverage, an inventory item, a record without parts (it has no place to name a proof) and an
  achievement's Implemented stage read it when reported done and `game-status/proof.ts` says not proven; `read/claims.ts` is
  the one place a reader asks. A record's part whose proof was written again after the report reads it too, with that reason
  ([project-status.md](project-status.md), "Changed since it was reported"). A quest beat takes the state of the act beat that names it. A quest's own steps are graded from
  its files and reports, so they keep their state. A page's correction of a claim (a picture gone from the game folder, a
  character's voice with no recording) wins over both Done and Reported done: it reads Partial. **One counting rule**: never counted as done, never a gap or incomplete, and when
  there is any it is its own number (`reportedCount`) and its own piece of the bar, on the tile, the room's figures, strip
  and filters, the sort (between the gaps and Done), Find (`reported`) and the record's heading. A whole whose parts are all
  done or reported is reported when any part is (`finished`). The sentence that names the missing proof stays beside it.
- **A state has one word everywhere**: Done, Reported done, Partial, Missing, Unknown, Not applicable; the check mark means Done only. A
  record's heading, its room row and the plan's tile must agree, and tests hold them to it. Decisions keep the Hall's own
  words (Proposed, Confirmed) through `DECISION_STATE`.
- **A folder that could not be searched is unknown with its reason**, never missing and never 0 (`notSearchable` in
  `read/l2/projectFiles.ts`): sounds, pictures, quest and dialogue lines alike. A search that found nothing says which files it
  could not read (`read/l2/assetUses.ts`, `soundGaps`). A Unity asset is also searched by the guid in its `.meta`.
- **The checks a game runs on itself** stand first in Tech, read from the files its tools write, with the version of the game each
  ran on ([game-workspaces.md](game-workspaces.md), "Evidence a game writes"). An older pass never has the mark of a pass.
- **Measured over time.** Tech keeps the readings of one indicator together across devices and draws a line only from two or
  more dated readings, placed by time. Vision shows the stored launch date and milestones, counted from the day of reading.
  The inventory, characters and acts rooms name who last wrote the whole production record.
- **A tile says what its room says.** `plan/summary.ts` adds metric values only when the reader gives them the same `counts`
  (`model/l0.ts`): measurements and unnamed numbers are never summed. Every check that reads `fail` is counted on the tile,
  whatever it is called, shows in its bar as missed, and nothing beside it says that all is met. A metric of `kind: alert`
  (a file in neither folder, a file no longer found) is what a narrow tile says first (`subWordings`, `plan/words.ts`).
  Records that are all `na` read "not needed".
- **One lookup per fact.** `read/l2/questVoice.ts` counts voice lines (final, recorded, temporary), `read/l2/artState.ts` says how far an
  inventory item is, `read/l2/enemyChecks.ts` reads the enemy register, `read/l2/rules/agree.ts` finds linked records that
  disagree. `voiceLines` and `voiceTakes` (`sources.ts`) are the one read of lines and takes, for the Hall's casting too: a cut
  line is gone, a take belongs to a line of its own quest, and the voice a character has is `voice_voices.status = 'cast'`, not
  an old round's verdict. A line's voice is `final` only when its approved take still counts by the Voice page's rule and the
  game's `quest.json` names it in `audioTake.takeId`; else it is `approved` (not in the game) or `outdated`, with the reason
  or that a new recording waits (`read/l2/approvedVoice.ts`). A quest with no readable record says it is not known.
  `speakersOf` (`questVoice.ts`) matches a quest's own cast to the Characters room, `pointsAt` (`rules/record.ts`)
  reads a stored address, `rollSteps` adds up a record's steps, and `sources.ts` holds the one reader of each stored
  document and of the combat tables. Do not count the same thing again somewhere else.
- **The room and the page are compared, not trusted.** `l2-conformance.test.ts` gives every catalog mixed step results and
  compares each row with its page: name, state and every step. `l2-agreement.test.ts` holds the cases an empty store cannot
  show (a picture that is gone, a line in two beats, a speaker under another id). A new kind of page joins the first by itself.
- **What changed is read from the game's own folder.** The room `game-history` (`read/gameHistory.ts`) needs no agent, engine or
  setting, only a git checkout: every change so far, those of 30 days, the newest by day, and how many files are new, changed,
  removed or moved against 30 days ago. The tile leads with the total, because the plan reads a falling figure as a loss.
  Merges are not counted and unsaved work is not seen, and the room says so. No checkout, no commit or nothing of this game in it:
  no room. Git fails: `no-source`, never 0. A copy with only the newest history (a shallow clone) is `partial`.
- **A store that fails is not an empty one.** `read/storeRead.ts` lets the page build and puts one warning in the log.
  A `codex` catalog with records keeps the room while no lore is written.
  A stored lore document or a quest folder that can not be read keeps its room on the plan with that reason, and
  `/floor/lore` answers an error instead of `null`; every 500 of a read route is one line in the server's log (`read/serve.ts`).
  The plan follows the same rule: a catalog room whose step results can not be read keeps its entry count, draws no
  progress and says so, one whose records can not be read is `no-source`, and so is the model spend room (`planStores.test.ts`).
- **The model spend is the studio's; a game gets its known share.** A run names a game only as a thought's part
  (`claude-terminal/spendShare.ts`). The room and the plan's tile show that share, the total and what names no game, and
  never divide the rest. A run without an amount is "cost not known", counted apart and left out of the average. Council
  runs and generated voice are not in this log, and the room says so.
- **A catalog's tile counts, it does not grade.** It says how many records there are and how many have any step written
  ("4 of 143 started", `l0/catalogAreas.ts`). Done, Partial and Missing of a step are given in the room and on the page
  (`l2/stepGrade.ts`).
- **Money flows are the design's.** The Economy room of such a game lists the ledgers that the step "Balance" of each currency
  wrote (`l1/moneyFlows.ts`). Without any, a game with decisions shows those about money.
- **A stored pass can still be blocked.** `read/l2/stepBlocked.ts` finds steps whose own text says they were blocked or
  not run; they read Partial with that reason. The stored verdict is not touched.
- **Reader text holds no code names.** `read/internalWords.ts` finds them; the original text goes under Sources.
- **Shared catalogs.** A stored record belongs to the game its provenance names (none = the sample game), but a catalog is one list, so a game whose manifest names it shows every row.
  `lib/floor/sharedNote.ts` words that for the room, the plan's mark and the footer's chip.

### What the server keeps

A built model is reused for as long as nothing it read has changed (`read/deps.ts`, `read/keep.ts`, `read/serve.ts`): the
stamp of every file it looked at, and a counter for every table, or one game's rows of a table, that its statements read,
are compared on each request. So a write to another game, or to a table the page does not use, voids nothing.

The database side needs no line in a reader (`src/lib/db-changes.ts`). What was read is taken from the statements that ran;
what was written is counted by temporary triggers of Poof's own connection, which are never in the file. A plain `SELECT` with
`game_id = ?` as a condition of its `WHERE` stands on that game's rows; **a join, an `OR` outside brackets or a second `SELECT` stands
on the whole table**, so a query on every page is worth keeping plain. What the counters cannot see voids everything: another
process wrote, the schema changed, SQLite counted a row they did not. A kept answer also ends at the full hour, because "today" and
"the last seven days" move on when nobody writes. `src/__tests__/api/floorFresh.test.ts` compares every kept answer with a fresh one.

**A builder must read files through `door.readJsonFile` or `places.resolveGameFile`, or call
`dependOnFile(abs)` itself**; a file read any other way can leave a stale answer. A list of files is read the same way:
the game's own files stand on its checkout's index (`l2/projectFiles.ts`), the files Poof keeps for a game on the stamps
of their folders (`l2/assetPictures.ts keptFiles`), and what changed in a game on the files of its checkout that move with a
commit (`gameHistory.ts`; `serve.ts` asks git before the build, so the server is not held). The browser checks by ETag (304).

Every read route is kept this way, the Hall and the record pages too. Anything a builder looks at that is no file and no row needs its
own signal: `dependOn(key, probe)` (running lanes, the list of quest folders), or `dependOnNow` when only a fresh read is right (a
council at work: reading the Hall is what settles a run whose process died).

### What the browser keeps

The Hall is confirmed by the server before it is shown, but a confirmation of the last two seconds counts: the header, Find, the room
and the Hall all hear of one change and share one answer. After a write of the page nothing held counts.

A game the server cannot answer for shows its error and **Try again**, in development too. The staged sample data
(`fixtureSource`, three games under their real ids) is read only when the address asks for it, `?sample=1`, in
development (`shell/sample.ts`): every layer then says it is sample data, the composer and the Hall send nothing, and
the server's models are not read.

`floor/data/floorCache.ts` is one in-memory cache per page load: a held model is shown at once and checked behind it,
and callers of one key share a request. `data/live.ts` refreshes on the game's status stream and when the tab comes back.
After a successful write call `invalidateFloor(gameId)`. A surface starts from `source.peek`, does not key on the identity
of `source`, and keeps what it shows when a background check fails. A room keeps each part it already has the same way
(`rooms/useRoomData.ts`). If the room has no rows, facts, lists or cards to keep, it shows the read failure and **Try again**.

A confirmed 404 drops the cached model and tells surfaces that may still show it.

**The page says when it could not refresh.** A failed refresh keeps the last reading and marks it as possibly old. The
cache remembers each model whose last read failed, `data/live.ts` reports a broken stream (`data/health.ts`), and
`shell/useTrouble.ts` puts one line in the band under the header (`shell/PageNotice.tsx`) once that has lasted 5 s:
that the facts may be old, since when, why, and **Try again**. It asks again by itself (2 s, doubling to 60 s, not
while hidden) and at once when the browser comes online or the tab returns; a read that works takes the line away. A
theme file that can not be used (`pof.theme.json`) is named in the same band and the page wears the normal look.

**A read ends.** One read, headers and body, ends after `UI_TIMEOUTS.floorReadReply` (60 s) as a failed read; so does the
list of games. After `floorReadSlow` (8 s) the plan, a room, a record, the Hall and the lore board say that it is taking
longer than usual (`shell/SlowRead.tsx`). **Try again** there and in the band gives up the reads on their way
(`retryReads`) and sends new ones; a given-up answer never lands.

**New things appear by themselves.** Every write that changes what a floor route answers tells the page after it
committed (`publishStatusChanged`, `lib/game-status/events.ts`): the status writes, the Decision Studio (also when a
council run it started ends and lands as a round) and the voice stores (`lib/voice/announce.ts`). A write that changed
nothing says nothing, and a read says something only when it wrote. The stream of a game also follows the built-in ids
that share its folder, under which the voice stores are kept.

**A file replaced on disk** under the same name is announced by nobody, so `data/mediaWatch.ts` looks: every 10 s while
the tab is visible, one request (`POST /files/stamps`) names the media files on the page and gets their time and size.
Only a changed file gets a new address (`&r=`), so nothing else is downloaded again; `files/media` lets the browser keep
an unversioned file for 10 s. A player that is playing keeps its file until it stops (`media/useSteady.ts`); an element
keyed on an address is keyed on `fileOf(url)`, so the old picture stays until the new one is there. An element that loads
its file by script says which in `data-media`. There is no watcher over a game's folder.

**The page starts with the plan and the place its address names.** The room, the lore board, the record page, the Hall and Find are
files of their own (`shell/layers.tsx`): fetched at once for the address, on intent, and the rest one by one when the browser is
idle. What is here renders at once. A layer waits by itself and not in a `Suspense`, whose placeholder React holds for 0.3 s. Code
that can not come (Poof was rebuilt under an open page) says so and offers to reload. Nothing the shell imports may lead to a layer:
take the function from a file of its own (`l2/recordTitle.ts`); `page-schemas.test.ts` names the chain that breaks this.

`data/prefetch.ts` reads a room or a record, and its code, on intent (70 ms of hover or focus). Pictures are asked for at the width they
are drawn at: `source.mediaUrl(game, path, { w })`, or `sizedPicture(url, w)` for a URL that came with a model.

## The address

One encoder, `src/lib/floor/url.ts`:

| `at=` | Place |
|---|---|
| (none) | the plan |
| `<room>` | a room |
| `<room>/<kind>:<key>` | a record; `&step=<step>` beside it opens one production step |
| `codex/<cast\|place\|thread\|faction\|event\|hole\|act>:<id>` | a selection on the lore board |
| `codex/<cast\|place\|thread\|faction>:<id>/record` | that lore row's full record |
| `story-map`, `story-map/quest:<id>` | the Story map; a chosen quest |
| `design-rules`, `design-rules/rule:<id>` | the design rules room and one rule with all its findings |
| `combat-lab`, `combat-lab/pair:<weapon>~<enemy>`, `.../weapon:<id>`, `.../enemy:<id>` | the Combat lab; a chosen pair, weapon or enemy |
| `hall`, `hall/<kind>:<id>` | the Hall, or one item in it |

The Lore room claims only what the documents say. A document status Poof does not know is shown in its own words, an
approval is what the document says about itself, a thread without a quoted setup is not recorded (never missing), and a
character kind Poof does not know stands under "Others". A link to an entry that is gone says so with the room open behind
it. The heading gives the day documents were last read, which is not the day all of them were. On a phone (720 px) one
pane shows at a time, the holes, the board or the chosen entry (`lore/onePane.ts`); the pane is kept on the history entry,
so Back and Esc step out and the address still names only the selection. A chosen hole, row or event and a full record
carry `TellLore`; the copied request stays only where a thought can not be sent. The Hall shows one line, "3 story holes
need you" (`hall/HoleLine.tsx`), for open decisions and unapproved holes: it is no Hall item and is in no count.
Beside it stands "30 recorded lines wait for your verdict" with the way to the Voice page (`hall/TakeLine.tsx`,
`read/hall/takes.ts`): the number of that page's own queue, and no Hall item either. An empty queue says what else waits.
The plan's Hall tile names the holes when nothing is queued, and both say instead when the lore can not be read.

The Story map (`floor/story/`) draws `FloorStory` (`GET /api/games/[gameId]/floor/story`, `read/story/`): every quest of
one game from its records, its quest files or the shared catalog, its act plan or composed arc, and its imported story, with
one list of problems that every number on the page counts. Acts stand across, places down (else storylines, else one row),
the main story on top, one mark per quest, signed by its coverage state ("!" wrong itself, "?" waits for the owner, hatched
when a quest before it is wrong). Acts stand in the order of the act plan, else of the number in their names (`read/story/actOrder.ts`); an act with
neither is counted as not recorded and never makes a need read as "a later act". On the Story map the owner can play through an imported story (leads are marked on quests and listed apart from
problems) and add a story file; both writes send the page token. A chosen quest says what each of its choices changes, and the pane lists the
endings of an imported story. It is built for 240 quests and tested at 800. A place opens into its storylines. **Names**, in the corner of the
board, puts each quest's name beside its mark: on by itself up to 60 quests and on a phone (`namesShown` in `story/model.ts`), else the marks alone show the
shape, and the storylines of an open place are always named. The pane
beside it says what needs a look, or shows the chosen quest; a chosen quest is the map's selection, never a record page, and
lines are drawn only from and to it, to other columns, at most 12 a side. Under a filter the pane lists the quests it leaves,
act by act (`Listed.tsx`), on a phone in the board's place. What the search finds stays lit on the board while there are words in the
field. A chosen quest of the list says its number in it and goes on to the next (`useSteps.ts`); closing it returns to the list where it was left
(`usePane.ts`). Open places, the filter, Names, the scroll and a phone's
act are kept for the session (`session.ts`). On 720 px one act shows at a time and the chosen quest is its own pane, pushed on
history; a filter brings up the first act that has some of it, and the strip counts them for each act. A quest with `tell` is handed to "Send a thought" with what the map says is wrong written in (the
problem pressed, why it can not be reached, its leads); otherwise the request is copied. Such a sentence is the page's (`says` of a
`RecordTarget`): it goes when the thought is about something else, and never replaces words the owner wrote. A quest, beat or act page links back (`OnStoryMap.tsx`, matched by the quest's `page`). The board is one tab stop:
arrows walk the row and go to the nearest mark above or below, F searches, N and Shift+N step through the quests of the filter, without one through the quests a problem starts at, from the chosen one, Esc lets
go of the quest, then the filter, then leaves.

The Combat lab (`floor/combat/`) reads `GET /api/games/[gameId]/floor/combat`: how long each weapon took to kill each enemy as
the game measured it, with "still alive" and "not measured" kept apart from a number, the date of the run, and whether the
weapon or enemy tables changed since. A game with no test and no test arena answers `null`. An enemy, powers or close-combat
table that can not be read keeps its room, which says so and counts nothing from that table. The page is a grid, weapons down
and enemies across: a number of seconds (hundredths under one second), the word "alive", or a dash for a pair nobody measured,
shaded from the numbers of the whole test run, so a shade means the same seconds in every way of measuring. Headings stay in view and only the grid scrolls; choosing redraws no cell. A switch per way of measuring and a list
of test runs appear only when there is more than one. Weapons and enemies are found by name and sorted by name, fastest or
slowest (against the chosen enemy or weapon, else the middle value; alive counts as slowest, not measured is last). The pane
says what to know (a warning first when the tables changed), or the chosen pair, weapon or enemy with links to their pages, to
an agent (a record with `tell` is handed to "Send a thought" with the sentence of the cell, else the request is copied) and a
link to copy. On 720 px an enemy or a weapon is chosen first and each step is pushed on history. Esc clears the search, then the
choice, then leaves. The test run, the way of measuring, the orders and the scroll are kept for the session (`session.ts`).
**Two test runs are compared** (`combat/compare.ts`, in the browser, from the grids the answer already holds). The test shown is set
against the one that ran before it, by their dates, until the owner picks another run or none: the pane says how many of the pairs measured in both are different and lists
them with both numbers, the largest difference first; those cells carry an arrow, down for fewer seconds; a pair, a weapon's or
enemy's list and the sentence for an agent say what it was. Nothing is claimed that the files do not hold: a pair one test left out
is not compared, "alive" against a number only counts when the number lies within the time that fight was given, and without
two dates the pane says that it is not known which ran first and asks the owner to pick. Why they differ is not known, so no word says that the game changed.
A run is called by its day; two of one day also by title, time or id (`combat/runName.ts`), in the list, on the page and to an agent.
The two lists of the pane, pairs that are different and pairs still alive, are gone through one after the other
(`combat/through.ts`): a pair that stands in one says "3 of 10" with Previous and Next, also by `N` and `Shift+N`, and the place is
kept while something else is looked at. On a phone a step takes the place of the last one, so Back leads to the list.
What is chosen opens at its name and seconds; what the owner comes back to (the list beside the grid, a phone's list) is
where they left it (`usePaneScroll.ts`). On a phone the title and the search make room for what is chosen.
`shell/useOwnPlace.ts` holds what the shell reads of the two places with a board of their own, and `floor/shared/` what they
both use.

A room's list keeps its own state beside it (`rooms/model/listUrl.ts`): `list` names the room the rest belongs to, then
`q`, `show`, `sort`, `page`, `as` (the view), `act`, `pattern` and `f` (column filters). Only what differs from the
room's default is written. Scroll and focus live in `history.state.floorPlace`, so Back returns to the same row. The
decision, tech, spend and economy rooms write the same grammar through `rooms/report/useInfoList.ts`, and
`shell/listMemory.ts` keeps each room's list until the page is reloaded.

History (`shell/route.ts`): opening a room or a record pushes an entry; `[` and `]` replace it. A result of Find pushes one
entry from every place, also into another game (one write carries the game and the place, `currentGame.openIn`); the place
already open adds none. Choosing a game in the switcher replaces. Browser Back returns to the exact place left: game, room,
list, Hall item.

A way back of the page's own (Esc, the header, a button that names a place) never changes the game: it pops only onto an
entry of the open game, else it rewrites this one. From a room or the Hall it leads to the plan. From a record it is one step
back, to what the record was opened from. An entry without `g` belongs to whichever game is open.

An `at=` that can not be read is rewritten to the plan and the page band says so until the owner moves. A well-formed room
or record the game does not have is said by the room or the record page.

The [Design rules](design-rules.md) tile appears when the game has a stored rule. It counts rules that hold, are broken, or
are not known. The room lists broken rules first. A rule page gives its reason and author, and record findings open
those records. A record page links back to the rules it breaks.

## L1: a room

`rooms/RoomPage.tsx` draws the rail and, beside it, `RoomBody` (a list, the economy ledger or a report) or `EmptyRoom`.
A room nothing measures offers a request for the agent; an address that names no room of the game offers none.

- **One index per collection** (`rooms/model/visibleIds.ts`, `roomIndex`), shared by the room and the record page's pager.
- **Search matches names in the script they are written in.** Common accents and apostrophes are folded.
- **The coverage strip opens the page containing the chosen row.** The page number follows the table's display order,
  including damaged rows placed first.
- **What a filter offers is what the list holds.** Acts head a story room and are not rows of it (`storyEntries`), so they
  are not counted. A value is worded by `filterWords` (`rooms/model/columns.ts`), in the form and on the tag alike.
- **The keys walk `data-pick`** (`rooms/useRoomKeys.ts`): the number of a record in its list. Each one takes the focus, also
  a record without a page, and the scroller's `data-count` tells End where the list stops. A run of small marks is one
  Tab stop (`data-marks`, `data-mark`).
- **A hint is `data-hint`** (`rooms/parts/useHint.tsx`), never `title`: it shows under the pointer and on a control the
  keyboard reaches. With `data-hint-clip` it speaks only when the words are cut off. Outside a
  room a control uses the shared `Tooltip`, and text nobody can focus uses `Noted` (`components/ui`): its note is part
  of the text for a screen reader and shows on hover and tap. `noNativeTitle.test.ts` fails on a native `title`.

## L2: a record of any kind

Every row of every room opens a record. A kind is four files:

1. the schema, `model/l2/<kind>.ts`, listed in `model/l2.ts` (`L2_KINDS`);
2. the family, `read/l2/<kind>.ts`, listed in `read/l2/index.ts`. `index` names the pages without building them and must
   stay cheap; `page` builds one (`read/l2/family.ts`);
3. the surface, `components/floor/l2/<kind>/index.tsx`, listed in `l2/surfaces.tsx`, where it loads on demand;
4. its name for the reader, in `l2/labels.ts`;
5. its group among connected records (Cast, Places, Items, ...), `GROUPS` in `l2/QuestDetail.tsx`. A kind without one
   does not compile.

| Kinds | What they show |
|---|---|
| `character`, `weapon`, `ability`, `spell` | the Proof Sheet: the production stages with their pictures, clips and sounds; without media, a record layout |
| `questmap`, `quest`, `beat` | an act as a board, a quest, one beat |
| `zone` | a place on its map |
| `encounter`, `enemy` | an arena to scale with its waves on one clock; an enemy against all the others |
| `item`, `table` | an item; a rules table (affix, loot, recipe, vendor, currency, faction, status effect) |
| `graph` | state machines, screen flow, dialogue, tutorials, controls, each from its written step (`read/l2/graph/`, pure layout in `l2/graph/layout.ts` and `scene.ts`) |
| `asset`, `audio` | a picture or sound of the inventory, with the videos and 3D models filed for it. When the game lost the file, Poof's kept copy is shown and says so |
| `economy`, `achievement`, `graphics` | a currency, source or sink; an achievement; the game's look, its variants laid over each other |
| `dimension` | one design decision, read from the Hall's builders. A decision has this page only |
| `pipeline` | every record of a game's own collections, the page of each imported asset file (`read/l2/assetFile.ts`), and the fallback for every catalog no other family draws. A new family adds its catalog to `DRAWN` in `read/l2/pipeline.ts` |

**Links.** A link from a game's own record is followed to any page Poof has, and the target's page lists the records that
name it, with the writer's reason (`read/linkTargets.ts`, `read/l2/linked.ts`). A link that leads nowhere is shown by name
as not found. The reader adds at most 40 resolved links and lists at most 40 unresolved targets. The omitted count includes
entries beyond either limit and any omissions already reported by the page.

**Open the proof.** Where a record or decision page says something is done, passed or failed and a file is named for it, one
control opens that file (`l2/proof/`, the payload's `open` from `read/proof/open.ts`): pictures, videos, models and
sounds in the viewers, everything else in a plain text reader. The reader is `GET .../floor/proof?path=`
(`read/proof/text.ts`). Because the server is open to the local network, it serves a file only when a claim, check or
record of that game names it right now (`read/proof/named.ts`), never one whose name usually holds secrets
(`read/proof/secret.ts`), only from the game's two folders, only text, and only as `text/plain` with `nosniff`. A file
over 256 KB shows its beginning and end and says how much is left out. For UTF-16 logs, both fragments start and end on
complete characters at the cut. Poof shows the file and reads nothing out of it.

Rules for a record page:

- Build from the shared parts in `l2/parts.tsx`, `l2/Production.tsx` and `l2/ScrollBox.tsx`: the heading with its state,
  "x of y steps done" and "Next:", the production list, sections, value strip, and links titled "Connected".
- The pager follows the list the room showed (its filter and order), not every record of the kind.
- Figures come from the row and the written steps only. Where two sources disagree the page shows both and says so.
- A number nobody recorded is absent in the sheet's model and reads *not recorded*. A total, share or chart that needs it is
  left out or says it is incomplete. A talk without marked speakers is counted as it is drawn, never as 0 lines.
- A link that names a line, state or screen nobody wrote is kept apart (`graph.missing`): the checks name it, it is no way
  out, and the player says that the line is missing.
- Whatever a block, card or line leaves out is counted where it happens, and a shortened text ends in an ellipsis. A step
  counts what it does not draw by why: `noted` (engine words, listed under Sources), `left` (fields for the tools) and
  `cut` (parts past the eighth block). A game's own data is told further than a step's result.
- A stored record's overview lists its edit history with the writer, date and reason. A collection's room search matches the same stored wording as the records API and announces the matching count.
- Under Sources an own record is read as it is stored, on demand (`GET /api/games/<g>/records?collection=&id=`): keys
  unchanged, private `_` fields left out and counted.
- **One part can be chosen**, and goes with a thought about the record: a box, rule or failed check of a diagram, and by
  press, tap or keyboard a row, card or titled block of a table or production sheet (`l2/PartArea.tsx`). It is in the address
  (`part=<type>:<id>`, replaced, not pushed), Esc takes it out, and changing the step drops it. A check with several boxes
  steps through them one press at a time ([dispatch.md](dispatch.md), "One part of a record").
- A value from a design is labelled as such, never presented as measured play.
- A record of the game’s own says who reported it and when under its name. Each step says one thing on the overview and on
  its own panel: its state, and what shows it or what is missing. A lost list of steps is called that and the parts stand as
  stored. A removed record keeps a page that says when and why. A model or video named as a picture is shown as what it is.
- The page does not scroll; regions do, with a visible cue and keyboard focus.
- A stage that moves its content itself (`l2/MapPieceStage.tsx`) has `overflow: clip`. With `hidden` the browser scrolls it
  to a marker reached with Tab and never back. The stage brings such a marker into view itself.
- A part nobody has written says so in a sentence. It never draws an empty list, an empty chart or a figure of 0, and a
  read that failed is said as a failed read (`Unwritten` in `l2/QuestMapBoard.tsx`, the sheets in `l2/table/`).

`read/l2/directory.ts` serves every indexed row's name and picture in one read, for the pager, Browse, links and Find.
A record that is on the page, also one drawn from `peek`, stays when its read fails, unless the directory no longer lists it.
On the page `useDirectory` and the story pages' `useRoom` keep the list they have when a refresh fails; with none to keep they carry
`failed`, and the surface says the list could not be read. An unread list never reads as an empty one. A picture file on a record page is drawn by `GamePicture`,
which says in words when it does not load.

**A throw takes its part, never the page.** Every layer, the header and the footer are wrapped by `shell/parts.ts`
(`shell/held.tsx` over `shared/SurfaceBoundary`), so a broken Hall, lore, Story map or Combat lab leaves the header with the games,
Find and + working. The card (`shared/BrokenCard`) says what stopped and that nothing recorded was changed, offers **Try again**
(which reads the game anew) and **Open the Floor Plan** (which drops `at=`), and folds the technical text away with a button that
copies it for an agent. Another place or game forgets the fault. Inside a record, a room and the plan there is a closer boundary
of the same kind, so their bar, pager and rail go on working. A dialog of the shell or the Hall that throws is closed and a line
says so (`closing`, `ClosingBoundary`); one inside a record shows the card with a way back to the record.

### Videos and 3D models

A record's files are looked at on one stage (`l2/show/`, block `show`): one thing large, the others a press away, and **Side by side** for any two of the page.
What a file can be shown as, and in whose words, comes from `lookAt` in `read/looks.ts`; the formats and the previews of closed files are in
[project-status.md](project-status.md) ("What Poof can show of a file"). A row wears a mark (`shows`) for what its page shows.

- **The viewer measures the model** (`media/model/measure.ts`): size, triangles, parts, textures, animations. It names what would mislead: a texture that
  is not there, a format without a unit, a longest side of about 1 m that nobody may have set, collision shapes and lower levels of detail it left out.
- **Two models turn together**, and **One scale** draws both to their true size. A file that does not say its unit gets no common scale. Two videos play on one clock; one is heard.
- **three.js loads only for a model that is on the screen**, and each decoder only for a file that names it, always from Poof itself. A model above 24 MB waits for a press.
- **A model asks only for files of its own game.** An address on another computer inside a model file is never fetched (`sideOf`, `media/model/load.ts`).
- **A list draws its own small picture** of a model that has none (`media/ModelStill.tsx`): one at a time, while it is on the screen, kept in memory only.
- Every mount of the viewer makes its own canvas: a canvas whose graphics were given back cannot be drawn in again, and StrictMode mounts twice.
- Everything the pointer does has a button. The wheel zooms only in the large view, so a page still scrolls.

## The Hall

The Hall writes the owner's decisions (through the status, Studio and thought doors, `hallWrites.ts`), and no door it writes through has an undo. Six rules keep an answer with its question:

- **The item on the page stays until the owner leaves it.** A refresh can reorder the queue or settle the item; it never puts
  another one under the note field and Enter (`useHallController.ts`, `held`). That holds when the item is not there at all: a
  link to something the Hall does not have, or an open item that left, is said in the matter's place (`GoneMatter.tsx`, no
  reply bar, no answering key) with a button to what waits; J / K and the list lead on, and words typed for it are shown to
  copy. A link is looked for in one more read, made after it was followed, before it is called gone (`useGone.ts`), and opens
  by itself when a later read brings it.
- **One press, one write.** A held Enter is ignored, Confirm waits `UI_TIMEOUTS.arrivalGuard` after the Hall moved on by
  itself, and a write that lands after the owner moved leaves them where they are.
- **A decision is answered through its open Studio question.** It can have several. A set-aside one takes no pick; a
  picked one takes only a moved pick or another kept set; an own answer then goes to the decision itself (`reply.ts`,
  [decision-studio.md](decision-studio.md)).
- **A question with options can end with several kept.** With two or more marked keep and none chosen, "Finish with N kept"
  (`F`) turns the reply to it and Confirm sends it; `Y` and `X` keep and drop the option in focus (`hall/finish.ts`).
- **Confirm draft names the draft that was read.** An agent can draft again on an answered decision, so the page shows the
  draft and the recorded answer apart. Confirm sends the displayed draft, including at the 4,000-character limit.
  The door checks it against the stored proposal before recording the answer (`reply.ts`, `draftOf`).
- **An item leaves the queue when it is answered, and comes back when the game moves past the answer**: a newer round or
  draft, or a click the agent could not apply (`docket.ts`, `recordedNow`). A problem whose choice the agent has not applied
  yet waits for the agent, also after a reload. **Answer again** opens any of them for another answer. A click the agent
  could not apply is asked for until the owner answers its target again or presses **Dismiss**; its matter keeps the
  agent's reason either way (`read/hall/operations.ts`, `dealtWith`).
- **The queue asks for the cheapest answer first** (`docket.ts`, `DECISION_RANK`): what takes one press (an option, a draft to
  confirm) comes before what has to be written, and what rests on an unsettled decision comes last. In a group, the decision
  that holds up the most others comes first and says how many ("Holds up 3"); its page names what it depends on and
  unblocks, each with a way to it (`decisionOf`: the lists hold subjects, not Hall ids). A decision that is answered and
  stopped by an open problem has nothing to confirm, so it is with the agent; a problem the owner must decide is its own item.
- **A question can be answered without writing** (`reply.ts`, `wordlessOf`; `WordlessAnswers.tsx`). A decision with no draft and
  no options takes `1` Let the agent decide or `2` Not needed in this game, and words typed there go along as the note; a
  problem that asks the owner takes Let the agent decide after its own choices. Nothing is sent before Confirm or Enter. A
  question left to the agent is with the agent until the agent settles the click, also after a reload; it comes back when the
  agent drafts, could not do it, or did not read the click in time.
- **Several questions nobody drafted can be left to the agent at once** ("Leave open questions to the agent" over the list,
  `LeaveDialog`): the dialog names every one the list shows, except those the owner began to answer. Ticked at first is what
  an agent works out or drafts anyway (`who` is not `ask`) and rests on nothing unsettled. Each ticked one is its own write
  through the same door, one after the other, as with the rechecks (`useHallController.ts`, `sendEach`).
- **What came since the owner last looked is marked "New" in For you and can be listed alone** (`hall/arrived.ts`, read through
  `lib/floor/doorSeen.ts`; per browser and game): a new question, a new draft or round on an old one, or one that came back.
  The first visit marks nothing. A mark stays until the owner opened the item and went on, or pressed "Mark all as seen"; on a
  phone the list alone opens nothing. It never decides what waits, and sample data is not noted.
- **Typed words are never lost unsent.** A note beside a conflict choice, a recheck, a review or a draft confirmation
  goes with the answer, and the reply bar says so; an ask without choices is answered in the owner's words. A write that
  did not carry some words leaves them in the draft (`reply.ts`, `unsentOf`).
- **A thought is reviewed in its matter** (`hall/ThoughtMatter.tsx`, `thoughtReply.ts`): the owner's words, the parts
  (title, state, gate), who works it, and what the part under review handed in. The reader sends items only for a part
  that can be answered now, and keeps the owner's send-back note apart from the failure Poof added under it. The reply
  bar offers what the state allows (approve, pick, send back with a note, resume, cancel with a second press); each
  write names the part the owner saw, and a 409 reads the game again. A note written for an earlier part is not sent
  until it is read on the new one. A session thought whose inbox item is unread says so; once read, a `running` or
  `applying` one offers **Tell my session again** (the resume route, `canTellSessionAgain`), which waits for nobody, and an expired or failed item
  never asks beside the thought it left waiting.
- **Voices are asked for in the Hall and on the Voice page** ("Ask for voices", when no round is open): it starts nothing and
  waits for an agent, which reads it in its inbox. A casting item is the owner's while a round waits for verdicts, or when
  nobody is cast and nothing was asked for or brought yet; otherwise, uncast, it is with the agent.
- **A voice is cast from the Hall** (`hall/voiceReply.ts`): every voice of the open round is marked cast, iterate or
  decline, with a note per voice and one for the round, and sent once through the Voice room's door with its own page
  token, under the round's game. With a cast, unmarked voices go as declined and the bar says how many; without one
  every voice must be marked. A closed round, no round, or a game whose voices cannot be written says why and offers
  no Confirm.
- **On a phone the Hall shows one pane** (`hall/onePane.ts`, 720 px and under): `hall` or a section is the list,
  `hall/<kind>:<id>` is that item over the whole width. Opening one adds a history entry, so Back finds the list.
- **Unsent answers and the session log live outside the Hall** (`hall/hallMemory.ts`), per game. The log ends with the page; the
  unsent answers are kept in sessionStorage too, so a reload of the tab brings a half-written one back.

## Send a thought

The owner says what to make or change from any place of a game (`floor/thoughts/`); the Hall reviews it
([dispatch.md](dispatch.md)).

A record page can send a thought about that record ('Tell an agent about this', `t`, +); see dispatch.md,
'One record, from its own page'.

- **Two ways in**: the header's `+` (which also offers Propose an area; a press on a free lot still opens Propose at
  once) and the key `T`, which does nothing while a text field or an open dialog has the keys. Find lists no actions.
- **The composer** is a modal dialog: the words (4,000 characters, the count shown only near the limit), the kind, and
  who works it: the owner's own session (default) or Poof's hidden run, each with what happens, and one line that says
  what Send will do. A room that draws exactly one kind (`THOUGHT_KIND_ROOM`: Characters, Story, Tech) preselects it;
  elsewhere it is Other. Nothing is added to the owner's words. Where there are none, a page can write in what it shows
  and the record does not say (`RecordTarget.says`: the Combat lab's pair with its seconds, a problem of the Story map),
  by its button, `T` or `+` alike; that sentence goes when the thought turns to something else. A page on staged demo data
  says why it cannot send.
- **Records can go with it** ([dispatch.md](dispatch.md), "Records handed over"): a room's "Hand 40 to an agent" opens
  this same composer with the listed records, the filter in words and a tick on each ("All", "None", "Remove the
  records"). They stay with the unsent words and are shown the next time the composer is opened.
- **One press, one write** (`thoughts/thoughtMemory.ts`, `sendNewThought` in `hallWrites.ts`, with the page token).
  Unsent words, kind, worker and records (with their part and step) are kept per game for this tab, through the same
  storage as the Hall's unsent answers (`shared/tabKept.ts`), so a reload or a crash does not lose them. A refusal or a
  lost reply keeps them, and a lost reply says the thought may have been recorded, also after a reload in the middle of a
  send. A sent thought is gone from the store at once.
- **After a send** the game is read again and a notice links to the thought in the Hall
  (`hall/operation:<game>:thought:<id>`). It stays until it is followed or dismissed, and it shows why a hidden run
  did not start. It is a band under the header that pushes the page down, so it covers nothing: the plan has no ground
  that is always empty, so on the plan too it takes its own height (a resting plan refits as it does for a smaller
  window; a zoom the owner chose is kept).

## The plan

Tiles are fitted by the measured width of their words (`plan/planFit.ts`, `plan/detailFit.ts`): a part that does not fit
whole is said shorter or left out, nothing is cut. During a gesture one transform is written; the building is redrawn at
rest. A phone cannot read the whole building, so it rests on the Hall with rooms of `READABLE_K` (`geometry.ts`,
`phoneViews`); Fit and the Overview show the building without wing signs. Two fingers zoom on a touch screen (the stage turns the browser's pinch off). There is no entrance animation: the first painted frame has every name and number. The stage clips
(`overflow: clip`) and moves itself: what the keyboard reaches off the stage is brought into view by the plan. It is one Tab
stop, on the room last visited, or on the Hall when that room is gone. A live refresh keeps a zoom the owner chose.
Changes since the owner last looked stay until the owner opens the room, by whatever way, or marks all as seen (once
undoable); time drops nothing. One comparison (`plan/changes/compare.ts`) makes the tile marks, the Overview's room
counts and the list behind the line at the foot of the plan (`ChangesList.tsx`), the worst first: a failing check, a
figure that fell, a room that lost its source or is gone, a new problem; then better; then new. Data that can not be read
is said as that, never as a loss. The notes are kept in the browser (`plan/seen.ts`, `changes/notes.ts`, read through
`lib/floor/doorSeen.ts`): a second browser starts over, and an empty game keeps an empty note so its first rooms are new.
They carry a counting version (`COUNTING`): raise it when Poof counts the same facts differently, and old figures are
read afresh and said once, not shown as changes.

What is broken is said by name (`plan/broken.ts`). An area's `damage` stands on its tile before the symbol, and in its
tooltip and spoken label; a failing check or damage that no line could hold is a corner mark. The tooltip names a room's
first two problems, how long they are open and who acts. The pill's "Look first" (`plan/attention.ts`) is, in order: a
problem only the owner can move, a failing check, damaged data, a missed target. A failing check is a metric verdict, or a
check of one of the room's decisions whose newest result fails and which the owner has not marked reviewed
(`read/gates.ts`, the rule the Hall's operations use). A decision no room lists has its check in the Hall only.

A game whose plan and Hall were both read and hold nothing says so (`plan/NewGame.tsx`), with the request for its agent
(`CopyRequest` of the home page, naming the game's folder). It leaves with the first fact somebody wrote. The rooms Poof fills by
itself do not end it: Tech with the results of the game's own checks, "What changed" and what the models cost. A failed read never
shows it.

## Keys and Find

- Keys are declared in `floor/keys/bindings.ts` and resolved in one place (`useFloorKeys`). A surface registers handlers,
  never its own `keydown` listener. The surface mounted last is asked first, a part's own key comes before its page's, and
  an open dialog takes every key. The shortcuts dialog lists only what is wired in the current view.
- `[` and `]` step to the neighbour: a room, a record, or on a full lore record the next one of its kind.
- What waits for the owner is one list, the Hall's queue (`hall/docket.ts`): the switcher's number and Find's "Waiting for you" read it.
  Folded into one button, the switcher shows the other games' total beside the open game's number, "at least" while one is not counted.
  The plan and the tab's number follow it on every layer (`data/prefetch.ts`, `modelsOf`); the other games are counted again
  one per `UI_TIMEOUTS.floorOtherGameCount`, in turn. The Hall's tile gives the time Poof last checked, not the model's
  `asOf`, and says when a count is being read or could not be. A recorded problem the owner has answered is held by an agent.
  A Studio question with a pending request or a running council is with the agent and not in it; it returns with a new round, or when the request is settled without one. So is one with no options yet, unless the agent's draft waits beside it.
- Find (`Ctrl+K`, `floor/find/`) indexes all games in the page, the open one first, in slices of a few milliseconds. Filters: `in:`, `game:`,
  `type:`, `<state>:<column>`. It keeps what it read of each game part by part (`find/kept.ts`): every game gets old after a
  minute and is read again quietly at the next opening, confirmed by the server, one game at a time. A part that failed keeps its last
  lines, is named with its time in the footer and is asked again at the next opening; a 404 goes. "Waiting for you" leaves out
  what this visit recorded, and from a write until the Hall is read again it says that it is checking.

## Gates

`src/__tests__/lib/floor/gates.test.ts` caps Floor Plan and study files at 400 lines and restricts `keydown` to `keys/` and `JSON.parse` to
`lib/floor/door*`. CSS modules use colour tokens and keep text at 12 px or larger. `src/__tests__/lib/floor/read/l2.test.ts` opens
every indexed page. In development one missing export makes every route answer 500, so create a file before importing it.

## Dependencies and review

Record, quest and decision pages show **Stands on** and **What stands on it** with reasons and links. Name hints have
their own disclosure. A recorded item also offers **What an agent is told**, the task brief and its estimated size.

**What may be out of date** opens from the plan or Find at `at=out-of-date`. The review list opens both nodes and
keeps one page of entries on screen. **Still true** records the owner's review through the status page gate.
[Game net](game-net.md)
