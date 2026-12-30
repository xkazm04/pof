# Decision Studio and the council

The Decision Studio is how a game's owner settles design decisions by comparing variants side
by side (text, images, runnable spike pages), picking one, writing their own answer, or asking for
another round with a direction. Variants come from the owner's agent or from the **council**:
the same brief run on several model x effort seats. The owner answers in the Floor Plan's **Hall**
(`/?g=<id>&at=hall`, one decision at `&at=hall/decision:<id>:<dimension>`); the Studio has no page of
its own. A pick writes the decision's answer through the Floor Plan's own owner door, so the status and the
Studio always agree.

## Where things live

- **Metadata in Poof's DB, media in a file area, nothing in the game repo.** The game repo carries
  only the game. Tables `studio_explorations`, `studio_rounds`, `studio_variants`, `studio_requests`,
  `studio_council_runs`, `studio_notes` (`src/lib/decision-studio/studioDb.ts`) and `council_runs`, `council_outputs`
  (`src/lib/council/councilDb.ts`), both on the shared `getDb()`.
- **File area**: `<db dir>/games/<gameId>/explore/<explorationId>/<roundId>/<label>/...`
  (`~/.pof/games/<id>/explore/` by default; `src/lib/decision-studio/fileArea.ts` refuses `..`,
  absolute paths and link escapes). Council runs write `<outDir>/<seatId>/...`; `outDir` must be
  inside `<db dir>/games/`.
- Wire types: `src/lib/decision-studio/types.ts` (`pof.studio/1`) and `src/lib/council/types.ts`.

## The Studio

- One `exploring` exploration per (game, decision). An exploration has rounds; a round has 1-12
  variants labelled A, B, ...; a round may be blind (seat identity hidden until the pick).
- **Submit** (`POST /api/games/[gameId]/studio/submit`, human-gated with the `x-poof-gate` page
  token like the Floor Plan) carries verdicts (keep/drop) and notes plus ONE of: a pick, an
  override (written as an `owner` round and picked), `finish: 'kept'` (below), or `more` (a direction;
  with a council preset it starts a blind council run whose outputs land as the next round, without
  one it queues a request for the chat agent).
- **A question can end with several options kept** (`kept.ts`), of any kind of option. `finish: 'kept'`
  takes the submit's verdicts first, then ends the question with every option of any round marked
  `keep`, in order of round and label. None kept is refused (400); one kept is stored and worded as a
  pick of it. It is a pick otherwise: state `picked`, one decision answer, history line and inbox
  item, working council runs stopped, blind makers revealed.
  - `studio_explorations.picked_ids_json` holds the set and `picked_variant_id` its first option, so a
    reader of one pick still reads a real one. Every reader that shows or tells a pick names the set:
    `pickedVariantIds` on an exploration, `kept` in the answers read, the media read and
    `payload.pick`, `picked` on each kept option in the Hall and the decision page.
  - The answer reads `Kept 3: round 1 A: <summary>; round 1 C: <summary>; ... (kept 3 in Decision
    Studio: <dimension>)`, with the owner's note before the tail. A set too long for the text limit
    ends "and N more".
  - The owner can end it again with another set, or pick one. The same set is refused (409) while it is
    still the answer.
  - For pictures to judge: one picture per option, 12 a round, more pictures are more rounds of the
    same question.
- **A question stays true.**
  - Opened with no round yet, it shows its question, who opened it (`by`, stored as `opened_by`) and any agent draft, which
    can still be confirmed. It waits for the agent, so it is not counted for the owner unless there is a draft.
  - `POST .../studio/explorations` refuses (409) a game with no status: the Hall lists decisions from the status, so
    nobody would see it.
  - Opened on a settled decision, the owner sees that the agent asks to reopen it (it waits once it has options), and the
    open and round answers carry `settled` saying so (`settledNotice.ts`).
  - The owner can move a pick to another option of a `picked` exploration (same transaction, history and one inbox item
    naming the files). It is the page-token submit only; a picked exploration takes no override and no `more`.
  - When the decision was answered differently since the pick (`decisionNow.ts`, `pickStands`), the Hall and the
    decision page say so with the current answer and show the option as "Picked earlier", never as picked. The same
    option can then be made the answer again.
  - Verdicts saved with nothing picked and no note ask nothing of anyone: the question stays on the owner's list.
  - The decision page lists rounds grouped by exploration, since each numbers its own.
- **Who made each option** (`makers.ts`): `pof_decide_add_round` takes `source` (`seat`, `model`, `effort`) per option.
  The Hall and the decision page say it on every option ("Maker not recorded" when nobody did). A blind round carries no
  maker in any answer, to the browser or the agent, until the owner picks or sets the question aside; it says only that
  the makers are hidden. "Blind council" is said only of a round a council made.
- **Blind means blind**: the Studio draws the order of a preset's seats for every run, so option A is not always the
  preset's first model.
- **What a seat is told** (`councilBrief.ts`; a seat sees nothing else): the question, the recorded answer when it is
  looked at again, the game's pitch, genre, engine and phase, the other settled decisions (the same area first,
  12,000 characters at most, the rest counted), every round with its marks and notes, the text of the newest four options
  marked keep, the owner's note (also one sent with this very ask) and their direction. What is not recorded is left out.
- **One council run per decision at a time**: `more` with a preset is refused (409) while a run still works on it.
  A pick or an override stops such a run (`stopCouncilRun`), since its round could no longer land.
- **A pick** marks the exploration picked, reveals its council runs, and calls `recordOwnerAction`
  (kind `answer`) in the same transaction: the decision's answer becomes the variant's summary plus
  "(picked in Decision Studio: <dimension> round <n> <label>)", with a history line and an inbox
  item for the agent.
- `GET /api/games/[gameId]/studio` lists explorations and pending requests, and lands finished
  studio-origin council runs as rounds (`syncRounds`). A seat that was stopped with work on disk (`partial`) lands as a
  variant whose summary starts with "Unfinished:". An option keeps the letter of its seat, so with seat A failed the
  round's one option is B. A seat with nothing usable is left out and named in the run's note, never the whole round.
  The summary is the answer's first line without its Markdown, since a pick makes it the decision's answer.
- **Notes and answers**: `StudioSubmit.note` travels with any submit, stored as
  `Exploration.ownerNote` (latest wins, history in `studio_notes`), appended to the answer on a pick
  and added to the council prompt on "more"; a note with no pick queues a `studio_requests` row whose
  direction is the note. The agent reads `GET /api/games/[gameId]/studio/answers?since=` (pof-mcp
  `pof_decide_answers`) each turn and passes the returned `next` as the following `since`;
  `GET /studio` carries `recentRequests` (the last 50 in any state, with `settledAt`).
- **One inbox.** `GET /api/games/[gameId]/status/inbox?state=pending` (pof-mcp `poof_inbox`, and the hook) holds the
  clicks (`items`) and, in `studio`, every unsettled request (`new-round`, `note`, `handoff`) and notice
  (`ownerWaiting.ts`). A **notice** (`studio_notices`, `ownerNotices.ts`) is what asks for no work: set aside, taken up
  again, saved marks or a note on a settled question. No page reads it, so it never looks like waiting work. One is
  pending per question: a newer change replaces it under a new id (the old id answers 409), and a pick or a request
  replaces it too. A council preset run is Poof's own work and queues nothing. Each of the owner's words is kept with the
  change it was said with (`words_json`): words of a change since undone (why they set it aside, once taken up) are
  reported apart, as `earlier`, never as what they say now.
- **Settling.** `POST .../status/inbox/ack` takes any of the inbox's ids (`rq-` and `nt-` too: `applied` = done), and a
  request is also settled by `POST .../studio/requests`; either way once. A read settles nothing.
- **A pick names its files.** The exploration keeps the id of the inbox item its pick wrote (`pick_inbox_id`), so the
  read adds `payload.pick` (`ownerPick.ts`): the option, the owner's notes, and each file's whole path with whose folder
  it is in (a variant's files live in Poof's) and `gone` when it is no longer there. `GET /studio?explorationId=` adds the
  same `fileList` to that one exploration for `pof_decide_list`.
- An id Poof does not know is refused by these routes and names the close one (`game-status/gameRefusal.ts`).
- Agent side: pof-mcp `decide` group (`pof_decide_list`, `pof_decide_open`, `pof_decide_add_round`
  with `copyFrom`, `pof_decide_requests`, `pof_decide_answers`, `pof_decide_request_done`); seed script
  `scripts/decision-studio/import-spike.mjs`.
- **What opens** (`fileKinds.ts`): pictures (SVG only as a picture), videos, sounds, 3D models, text
  files, and for a `spike` its page with the parts the page reads (js, css, wasm, pck, data, fonts).
  128 MB a file; the types a web build adds are served only from inside a round folder. A file that
  can not be shown is named with its reason when the option is opened, and in `notShown` of the
  answer to the agent that added the round. A file of a copied folder whose name says it holds secrets is not
  copied and is named in `leftOut` there; asked for by itself it is refused. `GET .../studio/option?variant=<id>` reads one option
  whole (full text, every file); the Hall's own read carries 600 characters and eight files.
- **A spike is a model's code** (`spikePage.ts`). It is served with `sandbox allow-scripts` (an opaque
  origin) and `default-src 'none'`, its own option folder as the only source of anything: no other
  address, not Poof's API, not another option. No forms, popups, top navigation, downloads or storage.
  `Access-Control-Allow-Origin: *` lets its module scripts, `fetch()` and textures load from "null".
  A page can always navigate itself, so the app frames a wrapper (`?play=1`, also served when the
  address is opened in a window) whose `frame-src` keeps the frame inside the folder. Writing routes
  refuse the origin `null`. **Still possible:** WebRTC and `preconnect` hints reach the network (no
  content policy covers them), and a page can busy-loop its own frame. An engine web build that needs
  `SharedArrayBuffer` (threads) does not run: that needs headers a sandboxed frame can not have.
  Byte ranges are honoured, so a clip can be scrubbed.

## The council (`src/lib/council/`)

- A run = mode + brief + seats. Seats: `claude` (`--model`, `--effort`) and `codex` (`-m`,
  `-c model_reasoning_effort=`); presets in code (`fable-high-vs-astra-xhigh`, `opus-vs-sol`, and `astra-vs-sol`, codex seats only, for pictures).
- Modes: `attempts` (every seat answers), `judge` (every seat scores the other seats' outputs, never
  its own model's), `synthesis` (the first seat fuses picked outputs). Kinds: `text` (no tools),
  `image` (codex image_gen), `spike` (a self-contained `index.html`, write access confined to the
  seat folder).
- Blind runs return no seats and no seat ids until `reveal`. At most 3 CLI children run at once
  across the machine (slot files in the temp folder); cancel kills each child by PID; a server
  restart marks orphaned runs failed (what an open image or page seat had written is kept, marked `partial`), and leaves a run another live server on the same database works on (`owner_pid`). Every run spends the owner's subscriptions.
- **Refused before anything starts**: an image brief with a `claude` working seat (it can not make images, so only a
  codex-only preset makes pictures), and an `outDir` a run already had or whose seat folders hold files (an old file
  would pass as a new result), and a reference file whose name says it holds secrets (`.env`, a key, a credentials file),
  because a reference is sent to the models. A CLI that ends in an error after writing its file fails the seat and keeps the file as
  unfinished.
- **A long transcript keeps its end.** Of what a CLI prints, the first 1 MB and the last 3 MB are held (`runChild` in
  `standard/packages/bridge`): the result is the last line, and a page that took many steps prints far more than that.
- **A blind run tells no seat from another**: the order of a preset's seats is drawn (Studio and `POST /api/council/runs`;
  explicitly listed seats keep the caller's order), and errors lose model and maker names (`makerNames.ts`: "Fable 5.2
  usage limit reached" is read as "the model usage limit reached"), also in the `note` of the Studio's `councilRuns`
  until the pick. The wording that is left can still hint at a program.
- **A run waits for a yes**: `POST /api/council/runs` starts only with `confirmed: true` (400 otherwise), and
  `pof_council_run` without it answers what would run (seats, models, model calls, time limit) and posts nothing. The
  Hall's start is its own door (`studio/submit`), where the owner's click is the yes.
- `/api/council/presets`, `/api/council/runs` (POST start, GET list), `/api/council/runs/[runId]`
  (GET, DELETE cancel), `/api/council/runs/[runId]/reveal`; pof-mcp `council` group
  (`pof_council_presets`, `_run`, `_runs`, `_get`, `_cancel_seat`). Stop (both DELETE/POST cancel routes) takes the
  page's token or an operator.

### The council in the Hall

- **Asking** (an open question, the reply bar's "New round" → "Ask a council…", `hall/CouncilAsk.tsx`). Before the start
  the owner reads each model and effort, the number of CLI runs, what comes back, the longest it can run, whose accounts
  it uses, what each seat reads, that no price is known beforehand, and what earlier runs of the same seats reported. No preset is chosen for
  them and the start takes a second press. It goes through `studio/submit` with `more.preset` and the page's token, so
  an agent gets 403. The typed direction is kept for the tab, per game and question (`shared/tabKept.ts`), so leaving
  the question, the Hall or a reload does not lose it; a started council clears it. "Propose an area"
  (`shell/ProposeMenu.tsx`) keeps its words the same way, per game, until the request is copied.
  A started council takes its direction, marks and notes out of the reply bar, which would otherwise
  offer them again as a new round for the agent; the page then opens the council's round by itself.
- **What can work** (`lib/council/facts.ts`, `GET /api/council/presets?facts=1`). A preset is not offered for a kind a
  seat can not make, or with a CLI that is missing or signed out. That is read from `claude auth status` and
  `codex login status` (`cliStatus.ts`), never from a model call; an unreadable answer is offered and said as unchecked.
- **Watching** (`CouncilRunCard.tsx`): each seat waiting, working for N minutes, finished, or failed with why; a blind
  run names its models as a set only. Stop for the run or one seat, each saying what is kept. A stopped, failed or
  partial run stays on its question until a newer round that is not the council's.
- **Every run is listed** in Operations (`lib/floor/read/hall/council.ts`, operation kind `council-run`), agents' too.
  Its game is the first folder of `outDir` under `<db dir>/games/`. A working run whose folder names no known game is
  shown in every game's Hall and said to name none; an ended one is only counted. Listed: all working runs, the newest
  five ended, and the newest of each open question; the rest are counted. 201 stored runs: 3 KB, 3 ms (2026-12-24).
- **Use** is shown as reported (CLI runs, tokens) or "not reported"; never a price. A seat that failed after its model ran
  shows what its program reported; a seat stopped half way has reported nothing. What a council says is an opinion:
  nothing it returns marks anything proven.

## The Hall and the Studio

**Keeping several.** Every option tile has Keep, Drop and Note; by keyboard, `Y` and `X` mark the option in focus or the
chosen one (and un-choose it), so `1 Y 2 Y` marks two. With two or more marked keep (recorded and unsent marks of every
round, `hall/finish.ts`) and none chosen, the reply bar offers **Finish with N kept** (`F`, also a response type). Choosing
it sends nothing: the line under the bar then says how many and which, that the question ends and that the agent is told,
and Confirm or Enter sends it. Until then Enter is still Save feedback. A question already ended takes another set, or one
pick.

A playable option has **Play** (on its tile, in Compare, in the whole-option view): the player is a
window over the Hall with stop, restart, fullscreen and a close button outside the frame. Nothing runs
until it is pressed. Compare gives two texts the whole window and puts a text beside a picture.

The Hall (`src/components/floor/hall/`) reads the Studio through `src/lib/floor/read/hall/explorations.ts` (explorations, rounds and
variants, with file URLs from `studioFileUrl`) and writes through `src/lib/floor/hallWrites.ts`: `studio/submit` for a pick, an own
answer, verdicts and notes, `more` (a new round with a direction) or `park`, and `studio/handoff`. `park: true` sets the question
aside: state `parked`, its council run is stopped, and it moves from the queue to Settled as "Set aside". `false` takes it up again,
unless the decision has another open question. Every link to a decision is `hallUrl(gameId, dimension)`
(`src/lib/decision-studio/urls.ts`).

**A requested round stays with the agent.** The reader sends each question's `requests` (direction, state, when asked and
settled, and the agent's note as `agentReply`), so what the Hall says does not depend on the page's memory. While a request
is pending and no round has come in since it, or a council run is working (`studioStatus` `with-agent` / `generating`), the
question does not wait for the owner: the docket puts it in "With the agent", and it can still be opened and answered. It
comes back when a round is added, or when the agent settles the request without one; the Record dialog shows the reply.
The Hall writes nothing of the owner's when read, but it does settle the council: orphaned runs are marked failed and a
finished run becomes a round through `syncRounds`, at once when the process that started it sees it end
(`councilPort.startCouncilRun`), else (after a restart) on the next Hall read or `GET /studio`.

**The open page hears of it.** Opening an exploration, a round, a submit that changed something, a settled request, a
council run that landed or failed and the hand-off each publish one `status.changed` for the game after their commit
([floor-plan.md](floor-plan.md), "What the browser keeps").

## The hand-off to production

- **When.** The Hall's queue is empty and the game has decisions: the empty state offers **Move to production: hand off to
  the agent** (`HallWork`).
- **What.** `POST /api/games/[gameId]/studio/handoff` `{}` (owner's page token; `src/lib/decision-studio/floorPlanHandoff.ts`) does three
  things in one transaction: it sets the phase to `production` when it was empty or `concept`, logs the planned run "Fill the
  Floor Plan rooms" (an existing run with that title is reused), and queues a request of kind `handoff` that tells the agent to
  follow [floor-plan-handoff.md](../agents/floor-plan-handoff.md), move the run and settle the request naming the rooms that
  stayed empty. It answers `{ floorPlanUrl, phase, workId, requestId }`.
- **Once.** That request remembers it, in any state: a repeat answers the same refs with `already: true` and writes nothing.

## Studio media for agents and tools

`GET /api/games/[gameId]/studio/media` (read only; `src/lib/decision-studio/media.ts`, `pof.studio-media/1`) gives, for each
decision with an exploration, the newest one that is not set aside: `picked` with its round number, or `exploring` with the newest
round's variants. Each item carries `thumb` (the variant's first picture, including SVG) and, for a spike, `entry` (its first page). It never
names a source, so a blind round stays blind. No page reads it.
