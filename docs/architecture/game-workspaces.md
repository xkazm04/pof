# Games: how Poof knows one and what it reads from it

A **game** is an id, a title, an engine and a folder. Poof reads that folder and never runs it. A creator's game is **registered as
data**: a folder with a `pof.game.json`, no code change. Two games are built into the code: `gtai`, the settings of a real game, and
`pof`, a sample without a folder.

Code: `src/lib/games/` (definition, registration, readers), `src/lib/voice/`, `src/app/api/games/`, `src/components/{voice,art,sim}/`.
The facts an agent reports about a game are another matter: [project-status.md](project-status.md).

## What a game is

`GameDef` (`src/lib/games/types.ts`). A key that is absent means "this game has none".

| Field | Meaning |
|-------|---------|
| `id` | a slug (`^[a-z0-9][a-z0-9-]{1,62}$`, `isWellFormedGameId`). It is minted, never a display name, so a game can change its title. |
| `title`, `framework` | the display name; the framework pack its manifest names, for Poof's own browser engine only |
| `engine` | `ue5`, `unity`, `godot` (with a version), `web`, `story`, `other` (with the engine's `name`) or `undecided`, and `root`, its folder. Poof manages every one alike; no page or write depends on the engine. `root: null` is a claim: no project bound. |
| `records`, `canonProfiles` | which of the older stored catalogs are a built-in game's ([floor-plan.md](floor-plan.md), "Records are stored data"). A registered game has none: it keeps its own records ([project-status.md](project-status.md)). |
| `runners`, `nights`, `decisions`, `studio` | where the game's own tools leave lanes, night pages and questions |
| `combatLab`, `art`, `voice` | the settings of the Combat lab's files, `/art` and `/voice` |

`resolveGame(id)` (server, `src/lib/games/registered/registeredGames.ts`) finds any game. `builtInGame(id)` (`registry.ts`) answers for the two built in and
runs in the browser too. `GET /api/games` lists each real game once: `gtai` only when its path resolves to a directory and no
registered game has that folder, `pof` never.

**One folder, two ids.** RTAI is registered as `rtai` from the folder that the built-in `gtai` points at. Its voices, quests, art
and combat settings are kept under `gtai`. `floorGame(id).dataIds` (`src/lib/floor/read/game.ts`) is the list of ids to read with, derived from the folders, so
no reader holds the pair in code.

## Registering a game

1. The game's own repo holds `pof.game.json` at its root (`pof.game/1`, `standard/packages/contracts/src/game.ts`):

```json
{ "format": "pof.game/1", "id": "neon-run", "title": "Neon Run",
  "engine": { "kind": "unity" }, "designDir": "design", "evidenceDir": "build/evidence" }
```

   `engine.kind` is `ue5 | unity | godot | web | story | other` (`version` optional). `other` needs the engine's `name` (`{ "kind": "other", "name": "Bevy" }`), so any engine
   can register. `framework` is optional and names a pack of Poof's own browser engine. `designDir` and `evidenceDir` are relative to the game's folder;
   `evidenceDir` defaults to `build/evidence`. Unknown keys are refused.
2. `POST /api/games { "root": "<absolute folder>" }`, which pof-mcp's `poof_game_register` and the start page's form both call. A folder that is
   registered already answers `created: false`.
3. The agent then onboards the game: [bring-a-game-into-poof.md](../agents/bring-a-game-into-poof.md).

A typed folder may stand in quotes or name the `pof.game.json` itself. Refused with the reason and what to do (`checkGameFolder`,
`registered/gameFolder.ts`): a path that is not absolute, not on disk, not a folder, not readable or inside Poof's repo; a missing or
invalid manifest; an id that is built in, reserved (`RESERVED_GAME_IDS`) or taken by another folder; a folder that is registered
under another id.

Poof stores only the id, the folder, the date and the last title it read (`registered_games`). **The manifest is read again every time**, so
the game's repo stays the truth. A game whose folder is gone or whose manifest broke stays in the list, under that title, with its
`problem`. A route under `/api/games/[gameId]` that needs the game itself asks `routeGame` (`game-status/routeGame.ts`): 409 for such a
game, with the advice to keep its id, and 404 for an id Poof does not know, naming the one probably meant. The Floor Plan's own reads
(`.../floor/*`) answer 404 with the reason. What Poof itself keeps, the status and the inbox, is still served for a game it cannot read.

**A network path** (`\\server\share`, `//server/share`, `\\?\UNC\...`) is refused when a folder is registered or moved to,
from the text alone and before any file call, because Windows signs in to the server when such a path is only looked at. A
mapped drive letter is fine. A game registered by a network path before this stays listed and readable as it was;
registering that path again is refused, and the owner can move it to a drive letter.

**A moved game** keeps its id, its date and everything Poof holds under the id. Only the owner points Poof at the new folder, from the
game's "cannot be read" page or from "Add a game": `PATCH /api/games { root, id?, confirm? }` (`registered/moveGame.ts`) takes the page's
token, so an agent gets 403. The folder must pass the same rules and name the same id. Without `confirm` nothing changes and the answer
says what would (two copies, or an old folder that does not answer). Nothing is copied or deleted. Every kept read is keyed by the folder
or by a file's full path, so nothing of the old folder is served afterwards.

"Add a game" is in the game switcher of every Floor Plan page. An open page reads the list again when its window comes back and every
30 seconds while visible, so a game an agent registers shows without a reload.

## The game's folder

`gameRootFor(id)` (`src/lib/games/gameRoot.ts`): `POF_GAME_ROOT_<ID>` when it is set (id in capitals, `-` becomes `_`), else the registered folder, else a built-in's
`engine.root` or one of its `otherRoots`. A set variable whose path fails to resolve to a directory returns `null` without falling back.
For a registered game the manifest is read from that folder too, and the owner cannot move the game from the page while it is set.
`noGameRootReason(id)` says why there is none.

Paths of the built-in settings are relative to Poof's repo root, or to `POF_GAMES_ROOT`. A worktree of Poof is not beside the game folders, so
set the variables there:

| Variable | Replaces |
|---|---|
| `POF_GAME_ROOT_<ID>` | the game's folder |
| `POF_GAME_RUNNER_ROOTS_<ID>` (`;` between), `POF_GAME_MASTERS_<ID>` | the lane runner roots and the folder of finished frames |
| `POF_GAME_NIGHTS_<ID>`, `POF_GAME_DECISIONS_<ID>`, `POF_GAME_ART_<ID>` | the night folders, the decisions folder, the art rounds |

## Rules for everything that reads a game

- **Absent is never zero.** A table, a figure or a file that is not there is named as missing, with the place it was looked for.
- **A broken file is not an empty one.** It keeps its place with the reason.
- **A path never comes from the request.** The route looks a name up in what the reader found, and checks the real path.
- **Game files are read tolerant of Windows** (`src/lib/games/laneJson.ts`): a byte order mark, UTF-16, and once, unescaped backslashes in a Windows path.
  What Poof writes is plain UTF-8, to a temporary file and then renamed (`atomicJson.ts`).
- **Poof writes into a game's files in two places only**: the Voice export and the casting log. Thoughts work in their own worktree
  ([dispatch.md](dispatch.md)).

## Evidence a game writes

A game's own tools run its checks and write one JSON file per check; Poof dates each against the commit the game is on.

`readEvidence` (`src/lib/games/evidence/readEvidence.ts`) reads `<folder>/<evidenceDir>/<kind>.json` in `pof.evidence/1`
(`standard/packages/contracts/src/evidence.ts`), and the older `pof.godot-evidence/1`. The first row that matches decides:

| Condition | Verdict |
|-----------|---------|
| no file | `deferred`: "no evidence yet" |
| not readable, another schema, kind or game, a required field missing, an optional key set to `null` | `fail`, with the reason |
| the game's commit cannot be read | `deferred` |
| the file names another commit (a short one counts when the full one starts with it) | `deferred`: "stale: evidence from <sha7>, HEAD <sha7>" |
| `status: 'fail'`, or a pass that counts failures | `fail` |
| a pass without `counts`, or with none passed and none failed | `unverifiable`: nothing shows that anything was checked |
| otherwise | `pass` |

A file that a decision's check, a quest's test or a part names as its proof is held to the same rules, against the commit it was recorded at
([project-status.md](project-status.md), "Proven").

No page shows this reader; it is feature B3 of [floor-first-scope.md](floor-first-scope.md).

**The room Tech shows the newest result of every check** (`src/lib/games/evidence/gameChecks.ts`, `src/lib/floor/read/ownChecks.ts`), of any game with a folder, also when no
agent has reported on it. The rules of the room differ from the verdicts above in one point, because a page has to say more than one word:

- **A result carries the version it is about**: the commit the game is at, "N commits ago", one that is not in its history, or not known. Only a pass at the
  current commit is a pass; an older one reads "Passed then" and has not the mark of a pass.
- **A pass that counted nothing is no pass.** It reads "Unverifiable" with the reason, and the tile counts it apart from passed and failed.
- **A failure stands until the same check passes**, also after new commits, as a failing check of a decision does. It counts on the plan's tile and in the
  room's band, and the band says how many results are not about the game as it is now.
- **A file is a check when it names an evidence format** in its first 4 KB. Everything else in the folder (telemetry, pictures) is left alone. A check that can not be
  read keeps its place with the reason.
- **A check of the same name as a reported pass or fail** (`recordMetric`) stands for both on the tile.
- Git is asked again when a file, `HEAD` or its log moved. When git gives no answer in time the version is not known, and the next read asks again.

## Where a game stands, and its lanes

`GET /api/games/<id>/where` (pof-mcp `pof_game_where`): the two folders a file can live in (`folders { game?, poof }`), the last commit (`main` of a built-in game, the checked-out commit of a registered one), the newest night
with a page, and the open questions. A reader that failed is named in `problems` and its figure is left out.

Unattended runs of the game (`games/gtai/night/night.mjs --root <root>`) are read by `src/lib/games/runners/`: each root's `night.json`, schedule, lane states,
cost and last commit. The Hall shows the lanes that run now, and the combat lab looks for tables in their worktrees. Nothing is written in a runner root.
The board names an unreadable or damaged `state.json` on its lane and keeps the other lanes visible. A missing state file means no sessions have been recorded.
When none of the named roots is on disk, the newest three night folders stand in.

## Quest packages (gtai)

`/gta --quest` takes one quest from brief to playable. A quest is a folder in Poof's repo, `games/gtai/quests/<id>/`: `quest.json` (`gtai.quest/1`),
`verdicts/lines.judge.json` and `art/<characterId>*`; council runs are in `quests/_council/<runId>/`.
The contract is `src/lib/games/gtai-quest/types.ts`; read its absent-value header first.

**Four checks, each read from the folder** (`src/lib/games/quests/questChecks.ts`; never a switch somebody sets):

| Step | Passes when |
|---|---|
| Council | `provenance.sources` names a path and the run's folder exists; more than one run that could be it is pending |
| Plan | the package parses, and `whyNotFiller` and `provenance.ownerNotes` are filled |
| Guards | no guard is blocked or unmeasured, and there is a judge report; a red guard with a written reason is let through and said to be, never counted as passed |
| Package | every line reserves `audio` and every new character has art |

Whether a quest ran in the game is not read from its folder. An agent records the test (`addEvidence` with `quest`), and
[floor-plan.md](floor-plan.md) says how the page reads it.

**Which copy is the quest** (`questCopies.ts`, the one reader). A quest is written in Poof's
`games/gtai/quests/<id>/quest.json` and copied into the game's `project/quests/<id>/`. The game's copy is the quest when it
exists and reads, else Poof's; the list is the union of both folders, and the game's folder is only read. Every page, the
ledger and its checks, the voices and the Story map take that copy. Art, council runs and judge reports stay in
Poof's folder, and the council's command line tools keep judging Poof's copy. Each snapshot carries `origin`: which copy,
what differs in plain words, and why a copy does not read. The judge report records no words. When showing the game's
copy, the line guard uses a score only if the line's ID and text match Poof's working copy. Changed or unmatched lines
are treated as unjudged and counted in `guards.judge.otherWords`.

`GET /api/games/gtai/quests` reads the folders on every call, and so does the Floor Plan. Nothing copies a quest or its
checks into the database (records an earlier sync left in the catalog `contracts` are not read by the quest pages and are not touched).

**What a pass costs.** Each input file is read once while it is unchanged (`fileCache.ts`), and what the checks compare a
quest with is built once for all of them: the line index of the ledger and the story graph with every quest in it. Each
check keeps its verdict until something it reads changes (`questPass.ts` says which), so a changed title runs only the
uniqueness check again for the others. Whether a kept page is still current is asked by file stamps (`questStamp.ts`).
At 240 quests a first read takes about 0.6 s and a read after a change under 0.2 s. A quest that makes the campaign
graph itself wrong does not change that: `storyBlame.ts` says from the quests themselves which errors the graph still has
without each other quest, and the graph without a quest is built only where that is not certain (the quest whose value
gives another quest's state its type, or one whose absence moves a write in front of a read).

- **Flow.** A council of two seats (Claude, Grok) writes 2 variants each (`gtai.questProposal/1`): A in the
  act's expected tone, B a deliberate swerve. The guards pre-score all 4 paths. The owner fuses them in an
  HTML artifact. The Director writes the package (`games/gtai/quests/<id>/quest.json`, `gtai.quest/1`), the
  guards re-score it, and a Godot runtime plays it. A red guard blocks unless the package carries an
  override for that guard with a non-blank reason (`assessQuest` in `assess.ts`). A guard that can not read the
  design (a council seat left a part out) is red with `DESIGN_UNREADABLE`; the other guards still run.
- **Campaign baseline** (`campaignBaseline.ts`). Pitch §2-4 as data: `GTAI_CAST` (the souls are the four
  ghosts in the owner's story order: Dent, Tonnage, Kerf, Ohm, one per act via `ACT_SOUL`),
  `GTAI_ARC` (owner beats per act, `[owner]` or `[proposal]`), and the campaign variables with their owning
  writer beats (`soul_<ghost>_unlocked`). `betrayer` and `act_antagonist_order` are protected open canon: declared with an **empty `writers`** list (the structural
  validator accepts it), so no quest may write them.
- **Story guard** (`storyGuard.ts`). `buildCampaignGraph(ledger)` emits `pof.storygraph/1` (project `gtai`,
  graph `gtai-campaign`): an entry, one `container` per act, the owner beats, then each ledger quest as a
  `contract` container (realises `contracts/<id>`), ordered by act, then id, with a same-act reader placed
  after the quest whose `q_` variable it reads. A quest's writes ride its outgoing edge; its reads guard its
  own entry edge. An act leads to the next one from its close, so what an earlier act wrote is there in every later one.
  The empty-ledger baseline validates with zero errors (7 `VAR_SINGLETON` warns: each arc
  flag is written once and read by no baseline node). `assessStory` codes: `PROTECTED_VAR_WRITE`,
  `ARC_VAR_NOT_OWNED`, `UNKNOWN_VAR` (quests may only add `q_*` variables), `READS_FUTURE_STATE`,
  `UNKNOWN_EXISTING_CHARACTER`, `NEW_CHARACTER_COLLIDES`, `NEW_CHARACTER_NO_DESIGN` (warn), plus
  `GRAPH_<code>` for every error the validator raises with the design merged in that it did not raise
  without it. An existing character must have a cast entry independent of the quest being checked.
  A graph finding on a variable a direct code already flagged is not repeated. The merge order is
  `storyOrder.ts`; a change to what the validator or the graph builder raises must keep `storyBlame.ts` exact
  (`storyBlame.test.ts` compares it with the two graphs).
- **Economy guard** (`economyGuard.ts`) against `games/gtai/balance/quest-economy.json` (provisional; the
  basis names the revision). Codes: `CASH_OUT_OF_BAND` (warn within 25% of the bound crossed, error beyond),
  `HEAT_OVER_CEILING`, `ENEMIES_OVER_BUDGET`, `WAVES_OVER_BUDGET`, `TIMER_NOT_ALLOWED`, `NO_FAIL_STATE`,
  `SOUL_UNLOCK_WRONG_ACT` (errors), `MINUTES_OUT_OF_BAND` (warn), and `CASH_VS_SOUL_UPGRADE` (info: the cash
  as a fraction of the cheapest soul-upgrade tier, the sink context). A number the design does not carry is
  `NUMBER_MISSING` (error), never inside the band; a judge entry without its two scores is `LINE_UNJUDGED`.
- **Line guard** (`lineGuard.ts`). Structural, always measured: `LINE_NO_PURPOSE`, `LINE_UNKNOWN_SPEAKER`
  (a quest character, `rivet`, or a soul voice from its own act on), `BEAT_UNKNOWN_LINE`, `DUPLICATE_LINE_ID`,
  `LINE_REUSED_FROM_LEDGER`, `TOO_FEW_LINES` (< 6), `NO_VOICE_BIBLE` (error for existing, warn for new
  speakers), `LINE_UNUSED` (warn) and `EDITORIAL_TELL` (warn). The tell patterns are **editorial**: nobody
  measured them against human dialogue, so every such message starts `editorial (unmeasured):`. With a
  cross-family judge report: `JUDGE_SAME_FAMILY`, `LINE_NOT_EARNED` (earned < 3), `VOICE_DRIFT` (warn),
  `LINE_UNJUDGED` (warn). The basis says `structural + judge(<seat>)` or `structural only; judge unmeasured`.
- **Uniqueness** (`uniqueness.ts`) against every other ledger quest: `DUPLICATE_SHAPE` (giver, verb and new
  mechanic equal; `null` equals `null`), `DUPLICATE_TITLE`, `NEAR_DUPLICATE` and `MECHANIC_NOT_NEW` (warns).
- **Vocabulary guard** (`vocabGuard.ts`, `questRules.ts`; the fifth guard, id `vocabulary`). The council's contract
  allows free verbs, bark tags and fail words; the Godot runtime plays only what the game repo's
  `project/data/tables/quest_rules.json` (`gtai.quest-rules/2`) declares. `ctx.rules` (`QuestRules`) is that table,
  read by `loadQuestRules(gameRoot)` from `gameRootFor('gtai')` (`POF_GAME_ROOT_GTAI` first, then `engine.root`),
  or passed explicitly to `loadQuestContext(root, judge, gameRoot)`. Codes (errors): `VOCAB_UNKNOWN_VERB`,
  `VOCAB_MISSING_TARGET` / `VOCAB_MISSING_LOCATION` (the verb row needs one), `VOCAB_UNKNOWN_EVENT_TAG` (a bare `when`
  tag that is neither an `event_tags` id nor `quest:<verb>_done`), `VOCAB_UNKNOWN_CONDITION` (kind not declared),
  `VOCAB_UNKNOWN_CONDITION_VALUE` (value outside `values` / `pattern`); warn: `VOCAB_FAIL_STATE_UNDETECTABLE` (no
  `fail_rules` row matches the phrase, whole words, first full-group match wins). Each finding names the offending
  verb or tag and its beat or line. Places (`questPlaces.ts`): when the game has staged this quest's places table (`project/data/tables/<quest_id_with_underscores>_places.json`, `gtai.questMarkers/1`, loaded by `loadQuestPlaces` into `ctx.places` by quest id), a beat's `location` must be a marker (`VOCAB_UNKNOWN_PLACE`), a vehicle-verb target (`enter_vehicle` handler) a vehicle and any other targeted verb's target an actor (`VOCAB_UNKNOWN_TARGET`), and an encounter verb's location a marker that holds an encounter (`VOCAB_NO_ENCOUNTER`), the same three rules as the runtime's `quest_beat_validator.gd`. A quest with no staged table yet (the world stages it after design) is not place-checked, and the verdict `basis` says so. No table
  readable => `unmeasured`. The guard is in `NON_OVERRIDABLE_GUARDS`: an owner override cannot waive it, because the
  runtime refuses the package at load regardless. The Guards step gets it through
  `assessQuest` (blocked fails naming `vocabulary:<CODE>`, unmeasured is pending). CLI: `council.mjs check <questDir>
  [--game-root <repo>] [--allow-unmeasured]` exits 1 when blocked and 3 when the vocabulary was unmeasured.
- **Autosave guard** (`autosaveGuard.ts`; the sixth guard, id `autosave`). Each quest design carries
  its autosave points. `QuestDesign.autosavePoints?: AutosavePoint[]` is `{ id, beat, at: 'start' | 'end', why }`; the
  game's save engine (rtai `d-save`) reads the field as written, and the quest's end is always an autosave, declared or
  not. Pure, needs no table. Errors, each naming the point id (or `#<index>`): `AUTOSAVE_MISSING` (absent or empty;
  a warn for a package whose `provenance.fusedAt` precedes `AUTOSAVE_REQUIRED_FROM` = 2026-11-04, error for every
  proposal and later package), `AUTOSAVE_BAD_SHAPE`, `AUTOSAVE_DUPLICATE_ID`, `AUTOSAVE_UNKNOWN_BEAT` (not in `beats[]`),
  `AUTOSAVE_BAD_AT`, `AUTOSAVE_EMPTY_WHY`. `assessQuest(..., designedAt)` takes the date; it is in
  `NON_OVERRIDABLE_GUARDS`. The council asks for the field in `brief.template.md`, `proposal.schema.json` (required,
  at least one point) and `validateDelivery` (unknown beat, duplicate id: the seat repairs before the guards run);
  `council.mjs check` prints each failing point.
- **Unmeasured.** A guard that lacks its input reports `unmeasured`. It never blocks and never passes. Today
  that is the economy guard with no table. A missing judge does not make the line guard unmeasured: it stays
  green or red on the structural checks, and its basis says the judge did not run.
- **Loaders** (`loadContext.ts`, plain node fs, also under `npx tsx`; not in the barrel). They read Poof's working copies
  (what the command line tools judge); the quest ledger hands `loadQuestContext` the shown copies instead. `loadLedger` reads
  every `quests/<id>/quest.json` whose folder does not start with `_`, and logs and skips one that
  `parseQuestPackage` (the Plan step's parser) refuses, because an incomplete package would throw in the guards of every
  other quest. `loadQuestContext` adds the economy table (`null` when missing), the voice bibles (basenames of
  `voices/*.md`) and the cast (`GTAI_CAST` plus every ledger package's characters). `loadProposals(runDir)`
  reads `proposals.{claude,grok}.json`; a missing file means that seat produced nothing.
- **Story map.** The Floor Plan's Story map (`at=story-map`, `src/lib/floor/read/story/`) reads the packages on every read: each quest with its act,
  giver, beats and what it waits for. Without recorded acts the main story is the composed arc (`campaignMapOf`, `src/lib/games/story/campaignMap.ts`); the
  beats it keeps for the owner wait for the owner either way. A quest folder that does not load is named.
- **Tests:** `src/__tests__/games/gtai-quest/` (one clean fixture, one mutation per code).

## Voice (`/voice`)

Quest lines become recorded voice here, and only the owner approves. Quest mode writes lines with `audio: null`; the Voice page proves
them, line by line, in play order. The page itself is described in [ui-shell.md](ui-shell.md).

- **Objects** (`src/lib/voice/`, tables created by `getVoiceDb()` on the shared connection):
  - `voice_voices`: a voice per character. The provider voice id, `source` (`designed` from a text description,
    or `stock`), the design prompt, the preview takes, and `status` (`candidate | cast`, one cast per character).
  - `voice_changes`: append-only history. Each cast and each take profile change keeps the value before and after;
    the casting log lists them under "Changes".
  - `voice_lines`: the line queue, a mirror of every ledger quest's `lines[]`. **Re-synced from the quest package
    on every read** (`syncQueue`); the package is the source of truth for the text. Play order is the act, then
    `provenance.fusedAt`, then the id; inside a quest, the order of `lines[]`. A line gone from its package
    leaves the queue but keeps its takes. A package that is on disk but does not load keeps the lines it last had
    (`readLedger` names it `unloaded`), so a typo in one `quest.json` does not empty its quest from the room. Each line also carries its **class** and **scene**, re-read with the
    text: `bark` when the package gives it `when` tags (the quest schema's own definition: condition tags for
    barks), else `story`; the scene is the first beat whose `lineIds` lists it (title + summary). The room and
    `voice.mjs line` show both, because a direction is written for a scene, and a bark is judged for repeat play.
  - `voice_takes`: per line, each take with its delivery direction (the words used), the text actually sent,
    the settings (model, stability, similarity, style, speed), the file, duration and loudness (ffprobe /
    ffmpeg `ebur128`; `null` = unmeasured), the longest internal pause (`silencedetect`; over 1.5 s the room flags a
    possible dropout), the **read-back** (`readbackText` + `readbackWer`: what a local Whisper heard and its word
    error rate against the line, digits read as number words; over 15 % the room flags "listen for garbled
    words"; an ear proxy for the words only, never the acting), and the billed characters. A take either screen
    flags (read-back or long pause) counts in its queue row (`flagged`) and in the status (`flaggedLines`), so
    the room and `voice.mjs status` point the owner at where to listen first.
    **Read-back status** (`readbackState.ts`): every take is `pending` (queued/running), `measured` (has a WER: a number is
    the only proof), `failed` (+ short reason: worker error, a take it could not hear, a thrown run, a restart that
    orphaned it) or `off` (`NODE_ENV=test` / `POF_VOICE_READBACK=0`). The room shows
    "read-back failed: <reason>" / "read-back off" apart from "pending" and a WER. Current takes that are `failed`/`off`
    count as `unscreened` (queue row) and `unscreenedLines` (status), apart from `flagged` (which is unchanged), shown
    in the queue and in `voice.mjs status`/`line`. Runs are **single-flight** (`readbackQueue.ts`: a module-level promise
    chain, one Whisper process at a time in the server process; later requests wait with their takes `pending`); the
    background call from `takes` never rejects (a throw lands as `failed`), and the manual `POST voice/readback` (also
    `voice.mjs readback`) shares the queue, first marks takes left `pending` by a restart (older than 5 min, not queued
    here) `failed`, and is the retry path. `voice_verdicts` is
    the verdict history.
- **States:** `no-takes`, `awaiting-verdict`, `all-rejected`, `proven`. A line is proven only by an approved take
  on its current text (a take carries the hash of the text it spoke, so a package edit makes it stale). At most
  one approved take per line: approving another marks the previous one `superseded`, history kept. **One definition
  of "current take":** `staleReason` in `lineQueue.ts` returns why a take is NOT current (`text-edited`; `wrong-speaker`:
  the take's voice row belongs to another character than the line's speaker now, e.g. a quest package reassigned the
  line; `recast`: the speaker has a cast voice and it is another one), and the queue, the line view (`TakeView.reason`),
  export (skipped / stale-in-game lines carry the reason) and `voice.mjs` all read it. Casting a different voice
  un-proves the character's lines (a re-cast event, registry `game-dialogue-voice-pipeline`); approving a take that
  is not current is refused 409 with the reason (`approval.ts`). **An approval that no longer counts is said, never
  shown as "no takes"**: `lostApproval` gives the approved take and its stale reason, the queue row reads "approval
  lost" with why (`QueueEntry.lost`), the status counts `lostLines`, a button leads to the next such line, and the open
  line says when it was approved and, after a text edit, what the old take says (`voiceLineState.tsx`).
  **Cast before render**: a speaker with no cast voice has no proven lines. A take from an uncast
  candidate (`pickVoice` still falls back to the newest candidate, so the owner can audition on real lines) reads
  reason `audition`: the line view labels it "audition", its Approve is disabled with the reason, the verdict route
  answers 409 "cast <speaker> first", export skips with that reason, and the queue row counts `auditions`.
  `castingDemand` (`castingDemand.ts`, pure) gives casting the line demand per speaker (story/bark counts of present
  lines, cast state, first appearance in play order) plus the cast voices that speak nothing; `casting` GET carries it,
  the Casting page lists "needs a voice" and marks cast characters with 0 lines, and `voice.mjs status` prints it.
  **Take profile** (`takeProfile.ts`, `profileEdit.ts`; `voice_voices.takeProfile`, JSON `{model, speed,
  stability, style}` or null): a CAST voice carries its render recipe.
  Set from the Cast tab through `POST voice/voices/profile` (behind the same human gate as cast and verdict; it answers
  how many lines the edit un-proved; `voice.mjs` only prints profiles). Generate and `voice.mjs takes` default every
  setting to the voice's profile; an explicit override is recorded on the take (and, differing from the profile, makes
  that take `profile-changed`). `staleReason` compares the take's recipe to its voice's CURRENT profile (model exactly,
  speed/stability/style within 0.001); a null profile never invalidates, so a voice without one behaves as before.
  **The cost is said before the press** (`editCost.ts`; `GET voice?view=cost`, read-only): how many approved lines a cast or a
  profile edit un-proves, about how many characters one new take of each is, and how many approvals count again when an
  earlier voice is cast back. It asks `lineState` about the voices as they would be, so it can not differ from what the
  edit does. The Cast tab, the take profile and a casting round show it; Generate shows its own characters and says when
  no take of it could be approved (another voice than the cast one, another model than the profile's).
  A profile edit therefore re-proves lines by regeneration only: a model change is a re-cast event (registry
  `game-dialogue-voice-pipeline`), a pace change a render change (`line-id-catalog-and-revision-diff`).
- **Provider** (`src/lib/audio-gen/providers/elevenlabs-speech.ts`, the `tts` kind): `/v1/text-to-speech/{voice_id}`
  with `eleven_v3` by default, where the direction becomes inline audio tags (`[whispers] [panicking] …`); on
  `eleven_multilingual_v2` the direction is recorded but not sent (tags would be spoken). Voice design is
  `/v1/text-to-voice/design` from the character's voice bible (`games/gtai/voices/<id>.md`), then
  `/v1/text-to-voice` creates the chosen preview on first use. Never a clone; the description carries an
  "original voice" clause.
- **The owner's page token** (`src/lib/voice/gate.ts`): `takes/verdict` and `voices/cast` require a browser fetch
  (`Sec-Fetch-Site: same-origin`) carrying the page token from `GET voice/gate`, which is minted only for a
  browser fetch and signed with a per-process secret (10 minutes). The CLI and agent tools are refused 403
  (`src/__tests__/api/voice-gate.test.ts`). The limit is written down: a local process that forges browser
  headers passes; the gate stops accidents and the agent path, not an adversary. In the page, **Approve unlocks
  only after the take has been played through as the game plays it** (80 % of it really played, `wasHeard` in
  `castingRule.ts`: moving the position is not hearing; the provider original does not count, because export writes the
  game's version, and a take that can not be made as the game plays it stays locked with that reason): a UI guard against
  approving unheard audio (registry `hitl-approval`, rubber-stamping), not part of the server gate; Reject stays open.
  A take that was heard stays so while the page is open. Cast works the same way for a voice with a preview (a stock
  voice has none and is judged by its takes).
  In a casting round, here and in the Hall, the same threshold applies.
  The page (`src/components/workroom/gate.ts`) renews its token at half-life and on focus or
  visibility, keeps a still-good one when a renewal fails, and sends a write once more, with a new token, only when it
  was refused for the token alone (`GATE_TOKEN_REFUSED`, `OPERATOR_TOKEN_REFUSED` in `gateHeader.ts`). Every Voice
  write carries it. Typed text is kept per field in sessionStorage until the server takes it (`workroom/keptText.ts`),
  the selected line moves only by the owner's click, and a cast that could not be saved at the provider keeps saying
  so (`voice/castUnsaved.tsx`) until it is saved at the first take or dismissed.
- **Routes** (`/api/games/gtai/voice`): `GET` (room state; `?view=status`; `?view=cost`; `?view=verdicts&since=<ms>`, the owner's
  verdicts and notes with each take's line and direction, read-only), `lines` (one line + bible + takes),
  `takes` (generate k; the new takes are then read back in the background by `scripts/voice/readback.py`, one
  Python process per batch, offline HF cache, off under `NODE_ENV=test` and with `POF_VOICE_READBACK=0`),
  `readback` (backfill: re-score stored transcripts, then read back takes not heard yet), `takes/verdict` (gated), `voices` (list, design, stock candidate), `voices/cast`
  (gated), `gate`, `audio?takeId|voiceId`, `export`.
- **Casting rounds** (`castingDb.ts`, `castingRound.ts`, `castingView.ts`; Voice room tab "Casting
  rounds", addressable as `/voice?g=<game>&cast=<character>`): a main character's voice is found over rounds of 1-5
  designed candidates, each from its own description, all speaking the same sample text, on `eleven_ttv_v3`
  with a recorded `seed`. Tables `voice_cast_rounds` (brief, sample, status `open`/`closed`/`cast`, the owner's
  round comment) and `voice_cast_candidates` (a `voice_voices` row plus round, label, seed, `parentVoiceId`,
  verdict `pending`/`cast`/`iterate`/`decline`, note). **Iterate** lineage: a child naming `parentVoiceId`
  reuses the parent's seed, so a refined description keeps the voice's identity. Routes: `GET/POST
  voice/casting` (view; design a round, which only adds candidates; `append: true` adds voices to the open,
  still unjudged round, up to 5, on its own sample text: used to re-run design calls that failed; one request per
  character is designed at a time, a second is refused before any paid call, and voices that arrive after the owner
  closed their round are kept as candidates outside it with a `note`), `casting/submit` (**gated** like a take
  verdict: the owner's WHOLE round at once, `submitRound`: every voice judged, at most one `cast` (with a voice cast,
  the pages send the unmarked ones as declined); a cast casts
  the voice, ends the round `cast` and saves the preview as a provider voice), `casting/art` (only images
  `games/gtai/voice/casting/art.json` lists, under `games/gtai/`; its `$roles` gives a role line to characters
  without a bible). The page is one line per voice (compact player, verdict toggles, a note) with the draft held
  in sessionStorage until the submit; characters are grouped Lead / Souls / Bosses / Cast (`castingTypes.ts`,
  client-safe) in the Roster layout (`castingRoster.tsx`: a sticky grouped sidebar, the art beside the bible
  as section cards, the rounds below).
  **Memory:** every change regenerates `games/gtai/voice/casting/<character>.md` (each round, description,
  seed, verdict and note); the reusable lessons are curated in `CASTING.md` beside it. CLI: `voice.mjs
  casting [--character]` and `voice.mjs round --character <id> --file <round.json>`.
- **Asking for voices** (`castingRequest.ts`; `POST voice/casting/request` `{ characterId, direction?, takeBack? }`,
  **gated**): the owner asks on the Casting page or in the Hall's casting item whenever no round is open. It starts
  nothing and calls no provider; `voice_cast_requests` holds one request per character, answered when a newer round
  exists. A character stands in the Hall's "For you" while a round waits for verdicts (cast or not), or with no cast,
  no round and nothing asked; asked for, or submitted with nobody cast, it is with the agent.
- **What an agent hears** (`voiceInbox.ts`, `ownerActions.ts`; inbox kind `voice`, `VoiceClickSchema`): a request or
  its taking back, a submitted round, a cast outside a round, and take verdicts (one unread item per quest, keeping the
  first unread time; the verdicts are read from `?view=verdicts&since=`). Queued in the transaction of the write; a
  click that changes nothing queues nothing. It goes to the registered game bound to the voice store's folder, else to
  `gtai`; two registrations of one folder leave only the one its `pof.game.json` names (else the newest).
- **Export** (`exportQuest`): only proven lines, mp3 to mastered Ogg Vorbis (ffmpeg; ElevenLabs has no ogg output) at
  `<gameRoot>/project/assets/audio/voice/<quest>/<line>.ogg`, and the game's
  `project/quests/<quest>/quest.json` line gets `audio: "res://…ogg"` (a String: the game's `quest_voice.gd` plays
  `audio` only when it is a String) and `audioTake: { takeId, voiceId, model }` beside it. A proven line the
  game's quest file does not have yet is reported (`not-in-game`) and no file is written for it; a quest file that can not
  be read stops the export before anything is written. Unproven lines are not
  touched, so a temp voice the game's audio lane set stays until its line is proven here. A line an earlier
  export left in the game (`audioTake`) whose take is no longer proven (text edit, re-cast) is listed as
  `stale` in the report, including when a replacement fails to master or write. The report names the line
  and the take still recorded in the game. Export copies the replacement beside the live Ogg and renames it
  into place after the copy succeeds, so a failed copy leaves the audio the game plays intact. The game root is
  `gameRootFor` (`POF_GAME_ROOT_GTAI` points tests at a fixture). Every written file is **mastered**
  (`mastering.ts`) the way the game's own processor (`tools/audio/process.py`) renders voice: mono, 44.1 kHz,
  `loudnorm` to the target the game declares in `project/data/tables/audio_mix.json` (`loudness.voice_lufs`,
  `voice_true_peak_db`; a game without a usable table gets -18 LUFS / -2 dBTP and the report names the
  fallback), Vorbis q4. It is measured after: the report carries `mastering` (target + source) and per line
  `lufs` / `onLevel` (within 1.5 LU). Provider takes arrive anywhere from -14 to -30 LUFS; unmastered, a
  whispered take would play about 12 LU under the mix the voice bus and duck were tuned for. The written file
  is a COPY of the room's as-game master of that take (below), so the game ships byte for byte what the owner
  heard when approving.
  A speaker the game hears through a device (Patch, the payphone router) gets its filter chain from the same
  table's optional `voice_treatments: { "<speaker>": "<ffmpeg chain>" }`, applied before loudnorm; only
  tone filters (`TREATMENT_FILTERS`: highpass, lowpass, bandpass, equalizer, acompressor, volume) are
  accepted, anything else is refused, named in the report, and that voice exports untreated.
- **UI:** `/voice?g=<game>` (`src/components/voice/`; its frame is shared with `/art`): Queue (grouped by quest,
  progress per quest, Export: one run per quest, the note names each skipped line under its reason, `exportNote.ts`), Line (text, speaker, takes as players, then the bible and generate k takes with a direction), Cast
  (voices with previews, cast, design from the bible). In a wide window the queue scrolls in itself beside the open line;
  in a narrow one the two stack. A line the owner opens is brought into the window in both, and the jumps stay over its
  takes (`voiceQueueTab.tsx`). **One pass over the waiting takes** (`voiceTakes.tsx`): the page opens on the first line
  that waits for a verdict; "Hear the N waiting takes" plays them one after another through their own players
  (`clipRun.ts`: a pause, another clip or a clip that does not load ends the run, and a failed one is named); "Approve and
  next" opens the next line that waits, says what was proven and puts the focus on its own "Hear" button. The other takes
  of a proven line stay unjudged: nothing is rejected that the owner did not reject. When no take waits, the same step
  goes to the next speaker who can be cast; the page says how many lines wait for a verdict, for a voice (and whose) and
  for takes (`leftToDo` in `voiceQueue.tsx`), and the Hall says how many wait for a verdict in one line that leads here
  (`read/hall/takes.ts`). **Cast on the line** (`castHere.tsx`): a line whose speaker has no cast voice
  shows that speaker's candidates, or a way to ask for voices when there is none to hear. Hearing the preview or an
  audition through unlocks Cast, and the auditions in that voice count at once, with no new render. A re-cast stays on
  the Cast tab. **Hear the scene** (`voiceScene.tsx`): the story lines of the open line's beat play in play order, as the
  game plays them, each with its approved take, else the newest one that waits for a verdict (`waitingTakeId`). A line with
  nothing to hear stays in the list with its reason; barks fire on their own tags, so they stand apart and play alone. It
  judges nothing: a take heard there counts as heard on its line. Players are native `<audio controls>` (`voiceAudio.tsx`); a
  source that fails to load says why instead of looking silent. A take plays **as the game plays it** by default
  (`audio?takeId=&as=game`, `asGame.ts`: the export master, rendered once per take and target into
  `<voiceDir>/as-game/`), so the owner judges the level and device filter the player hears and compares takes
  at matched loudness; a toggle plays the provider original, and a failed master falls back to it once, saying so.
  Cast previews play the same way (`audio?voiceId=&as=game`): design previews arrive up to ~9 LU apart, and a
  louder candidate otherwise wins the casting A/B on level alone. The queue and the open line re-read every
  `UI_TIMEOUTS.voiceRoomPoll` (5 s) while the tab is visible, so takes the CLI generates appear by themselves.
  Generate runs once at a time per line and design once per character: the server refuses a second with 409 before any
  provider call (`takesBusy`, `designBusy`), and the page keeps the run and its result across line and tab (`runs.ts`).
- **Headless:** `games/gtai/voice/voice.mjs` (`status`, `next`, `line`, `verdicts`, `readback`, `takes`, `design`, `stock`, `voices`,
  `export`; no approve, reject or cast), driven by `/gta --voice` (`.claude/skills/gta/SKILL.md`, Voice mode). `takes`,
  `design` and `round` pay ElevenLabs and do nothing without `--yes`: they print what they would ask for and end with
  code 4 (`scripts/consent.mjs`), after free reads only. The rest is free, `stock` included.
- **Tests:** `src/__tests__/lib/voice/` and the gate refusal test above.

## Art rounds (`/art`)

A look-only archive of the old rounds: the pictures and what the owner said then. Pictures are judged in the Hall, for every game, so nothing here asks
for an answer or writes one; the page says so and links to that Hall. The list, round detail and picture routes all use the same art folder, configured
through `POF_GAME_ART_<ID>` or the game's `GameDef.art.root` default (gtai: `games/gtai/art-direction`).

- A round is a folder of pictures under the art folder, directly or in `img/`. Its title is the first heading of `README.md`, else of `TARGETS.md`. Folders
  starting with `.` or `_` are skipped.
- **Order:** rounds with a date in the folder name (`YYYY-MM-DD`) come first, newest day first. The others follow by their newest picture's file time, which a
  fresh checkout resets, so no date is shown for them.
- `GET /api/games/gtai/art` lists the rounds with their picture counts, `?round=` gives one, `art/media?round=&image=` serves a picture that the round lists.
  The art route has no `POST` (405).
- A picture is matched to its entry in the round's `verdicts.json` by `<round>__<name>`, else by the older pages' `<entry.round>_<entry.image>`, else by the
  file name. The recorded word is shown in plain English (`keep`, `drop`, the older `iterate`, any other word as written), with the comment. Entries that match
  no picture are counted in one line, including when those entries are the round's only recorded answers. `verdicts.json` and `verdicts.history.jsonl`
  stay in the game folder as they are.
- An answer typed while the page still took answers and never sent is still in that tab's `sessionStorage` (`pof:art-draft:<game>:<round>`). It is shown on
  its picture as "Not sent" text, and goes only when dismissed.
- Code: `src/lib/games/art/`, `src/components/art/`. Tests: `src/__tests__/games/art/`, `src/__tests__/components/art/`.

## The combat lab's files

The Combat lab is a place of the Floor Plan ([floor-plan.md](floor-plan.md)); it has no page of its own. For a game whose files Poof
knows, it reads the combat tables and the arena's test runs from the game folder and its lanes. It only reads. Code:
`src/lib/games/combatLab/` (`combatTypes.ts` is the table's shape), `src/lib/floor/read/combat/`. Tests: `src/__tests__/games/combatLab/`,
`src/__tests__/lib/floor/combat/`.

- **Config, not constants.** `GameDef.combatLab = { tables: { weapons, enemies, powers }, telemetryDirs, laneRoots }`
  (paths relative to a game root or a lane worktree; `laneRoots` are runner-root folder names).
  `tables.melee` is optional (GTAI: `rivet_melee.json`, rivet-motion's timing data, schema `gtai.rivet-melee/1`: groups
  `claw.hits[]` + `shock`, 60 Hz ticks; `meleeRecords.ts` flattens it to one row per hit and derives `windup_s` / `cycle_s`);
  a configured melee table that is absent reads "not written yet" like the others, an unconfigured one is not listed.
- **Sources** (`resolveSources`). `main` = `gameRootFor`; every lane worktree that exists in a `laneRoots` root. Per table the
  first source that has it wins (the game root first, then each lane); test runs are every source's, newest first, and a copy
  carried by several lanes shows once.
- **Engine `user://` folder** (`GameCombatLab.userData`, GTAI: `%APPDATA%/RTAI Uprising`, from the project's
  `custom_user_dir_name`). A run that logs to `user://` lands there whatever worktree it ran in, so it is one more source
  (`userdata`): telemetry only (its own `telemetryDirs`), never tables. Included only when the folder exists.
- **Schema-tolerant, because the lanes own the schemas.** A table is an array of records, a map of id to record, or an
  object holding one under a key (preferring the table's own name); nested records flatten one level; at most 14 columns
  and 200 rows, the rest counted, not hidden silently. A test run is read by key name (`read/combat/words.ts`): hit rate, shots,
  damage taken, knockdowns, turn rate, top speed, and time to kill as `{ weapon: { range: s } }`,
  `{ weapon: { range: { mean } } }`, a record list, or the arena lane's own `gtai.arena-telemetry/1` `ttk_s`
  (`{ "static_05m": [seconds, ...] }`: the spawn id carries motion + range; seconds are averaged per spawn, with the
  session's `weapon` when it names one). The arena writes `-1` for a latency it never measured and `0` for the
  hit rate of a no-shot session; both are left out. `telemetryDirs` lists every plausible folder, because the arena's brief names none.
- **Absent is never zero.** A table that is not there is `missing`; one that cannot be read is `invalid`, and its room says so.
- **Arena stations** (`GameCombatLab.stationsDir`, GTAI `project/data/tables/arena_stations`; `readStations.ts`). The arena
  lane's brief makes every lane plug in through one `arena_stations/<lane>.json`. The real files hold a `stations` array
  (`{ lane, schema, stations: [{ id, name, area|kind, spawns[], props[], tuning[], measures[] }] }`, several stations per
  file; a bare station object also reads). The Combat lab lists one row per station across the sources, counting by key name
  (`spawn*`, `prop*`, `tun*`/`expose*`, `measure*`/`report*`; `kind` stands in for a missing `area`); a count the entry lacks
  reads "not in file", an unparseable file is flagged, and no files says where they are expected. A lane file carried by several worktrees (the arena worktree holds a copy of `ghost-powers.json`) lists once per `(file, station id)`: the copy from the lane whose id equals the file name wins, else the first source read.
