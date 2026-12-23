# Decision Studio and the council

The Decision Studio is how a game's owner settles design decisions by comparing variants side by
side (text, images, runnable spike pages), picking one, writing their own answer, or asking for
another round with a direction. Variants come from the owner's chat agent or from the **council**:
the same brief run on several model x effort seats. Since 2026-12-21 the owner answers in the
**Floor Plan's Hall** (`/layout?v=cockpit&g=<id>&at=hall`, one decision at
`&at=hall/decision:<id>:<dimension>`); the standalone `/decide` page was deleted outright (owner
decision 2, `floorplan-v2-port.md`). A pick writes the decision's answer through the Floor Plan's own
owner door, so the status and the Studio always agree.

Design record: Obsidian `Spark/ideas/decision-studio.md`.

## Where things live

- **Metadata in Poof's DB, media in a file area, nothing in the game repo.** The game repo carries
  only the game. Tables `studio_explorations`, `studio_rounds`, `studio_variants`, `studio_requests`,
  `studio_council_runs` (`src/lib/decision-studio/studioDb.ts`) and `council_runs`, `council_outputs`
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
  override (written as an `owner` round and picked), or `more` (a direction; with a council preset
  it starts a blind council run whose outputs land as the next round, without one it queues a
  request for the chat agent).
- **Blind means blind**: the Studio draws the order of a preset's seats for every run, so option A is not always the
  preset's first model.
- **One council run per decision at a time**: `more` with a preset is refused (409) while a run still works on it.
  A pick or an override stops such a run (`stopCouncilRun`), since its round could no longer land.
- **A pick** marks the exploration picked, reveals its council runs, and calls `recordOwnerAction`
  (kind `answer`) in the same transaction: the decision's answer becomes the variant's summary plus
  "(picked in Decision Studio: <dimension> round <n> <label>)", with a history line and an inbox
  item for the agent.
- `GET /api/games/[gameId]/studio` lists explorations and pending requests, and lands finished
  studio-origin council runs as rounds (`syncRounds`). A seat that was stopped with work on disk (`partial`) lands as a
  variant whose summary starts with "Unfinished:".
- **Notes and answers** (2026-12-18): `StudioSubmit.note` travels with any submit, stored as
  `Exploration.ownerNote` (latest wins, history in `studio_notes`), appended to the answer on a pick
  and added to the council prompt on "more"; a note with no pick queues a `studio_requests` row whose
  direction is the note. The agent reads `GET /api/games/[gameId]/studio/answers?since=` (pof-mcp
  `pof_decide_answers`) each turn and passes the returned `next` as the following `since`;
  `GET /studio` carries `recentRequests` (the last 50 in any state, with `settledAt`).
- Agent side: pof-mcp `decide` group (`pof_decide_list`, `pof_decide_open`, `pof_decide_add_round`
  with `copyFrom`, `pof_decide_requests`, `pof_decide_answers`, `pof_decide_request_done`); seed script
  `scripts/decision-studio/import-spike.mjs`.
- **Spikes are self-contained.** Files are served by `GET .../studio/file/<path>` with
  `Content-Security-Policy: sandbox allow-scripts` and `nosniff`, into `sandbox="allow-scripts"`
  frames (an opaque origin). The route also sends `Access-Control-Allow-Origin: *`, because module
  scripts, `fetch()` and WebGL textures of such a frame are cross-origin loads: a built page (Vite
  output) can then load its own files. It answers no credentials, so what it opens is reading the
  Studio file area, nothing else of the app. Byte ranges are honoured, so a clip can be scrubbed.

## The council (`src/lib/council/`)

- A run = mode + brief + seats. Seats: `claude` (`--model`, `--effort`) and `codex` (`-m`,
  `-c model_reasoning_effort=`); presets in code (`fable-high-vs-astra-xhigh`, `opus-vs-sol`).
- Modes: `attempts` (every seat answers), `judge` (every seat scores the other seats' outputs, never
  its own model's), `synthesis` (the first seat fuses picked outputs). Kinds: `text` (no tools),
  `image` (codex image_gen), `spike` (a self-contained `index.html`, write access confined to the
  seat folder).
- Blind runs return no seats and no seat ids until `reveal`. At most 3 CLI children run at once
  across the machine (slot files in the temp folder); cancel kills each child by PID; a server
  restart marks orphaned runs failed, and leaves a run another live server on the same database works on (`owner_pid`). Every run spends the owner's subscriptions.
- `/api/council/presets`, `/api/council/runs` (POST start, GET list), `/api/council/runs/[runId]`
  (GET, DELETE cancel), `/api/council/runs/[runId]/reveal`; pof-mcp `council` group
  (`pof_council_presets`, `_run`, `_runs`, `_get`, `_cancel_seat`).

## The page is the Hall (2026-12-21)

The Studio has no page of its own any more. The Hall (`src/components/floor/hall/`, "Match Cut", see
`project-status.md` "The page") reads the Studio through the Floor Plan's hall read model
(`src/lib/floor/read/hall/explorations.ts`: explorations, rounds and variants with file URLs from
`studioFileUrl`) and writes through the same doors the `/decide` page used (`src/lib/floor/hallWrites.ts`):
`studio/submit` for a pick, an override, verdicts and notes, `more` (a new round with a direction) or `park`
(true sets the question aside: state `parked`, its council run is stopped, it leaves the owner's queue and shows
under Settled as "Set aside"; false takes it up again, unless the decision has another open question),
and `studio/handoff` for the move to production. Every link to a decision is `hallUrl(gameId,
dimension)` (`src/lib/decision-studio/urls.ts`, over the Floor Plan's `floorHref`).

History (deleted 2026-12-21, see git): the `/decide` page (`src/app/decide`, `src/components/decide/`,
2026-12-18..19) drew one decision per screen with option cards, a note-only dock, a board for large
rounds, a derived per-decision status, a completion sheet and hand-offs to desktop chat apps. The
Hall absorbed its reading order and its writes; its option-card parser and desktop hand-offs were not
ported.

## Decide -> Floor Plan (2026-12-19, spark decide-to-floor-plan)

- **Studio media** (`GET /api/games/[gameId]/studio/media`, read-only, not guarded;
  `src/lib/decision-studio/media.ts`, `pof.studio-media/1`): per dimension with an exploration, the
  NEWEST exploration that is not parked speaks: `picked` (the picked variant plus its round number)
  or `exploring` (`current`: the newest round's variants). Each `MediaItem` carries `thumb` (file URL
  of the variant's first png/jpg/jpeg/webp/gif) and, for a spike, `entry` (its first .html). No
  `source` ever (blind rounds stay blind). Optional keys are omitted, never null. The file URLs come
  from `src/lib/decision-studio/urls.ts` (`studioFileUrl`), the one encoding the Hall's read model
  also uses. No page reads this route since the old Floor Plan retired (2026-12-21); it stays for
  agents and tools.
- **Completion** (`src/lib/decision-studio/completion.ts`, pure, client-safe): `completionOf(snapshot)`
  over EVERY decision (the 65 of `DEFAULT_DIMENSIONS`, plus any a genre pack adds), explored or not;
  settled = `confirmed | locked | evidenced | na`, a decision the snapshot lacks is `open`. Answers
  `{ total, settled, open[], byArea[] }` in area order.
- **The hand-off button** is the Hall's: when its queue is empty and the game has a decision
  source, the empty state offers **Move to production: hand off to the agent** (`HallWork`), which
  posts the handoff below once and says so. (The `/decide` completion sheet that did this before was
  deleted with the page.)
- **Handoff** (`POST /api/games/[gameId]/studio/handoff` `{}`, human-gated with the `x-poof-gate`
  page token like submit; `src/lib/decision-studio/floorPlanHandoff.ts`): in one transaction,
  `setMeta { phase: 'production' }` only when the phase is empty or `concept` (a later phase is
  kept), `logWork { title: 'Fill the Floor Plan rooms', state: 'planned' }` by the agent (an existing
  run with that title is reused), and a `studio_requests` row with `kind = 'handoff'` and
  `exploration_id = ''` whose direction tells the agent to run `docs/agents/floor-plan-handoff.md`
  for the game, move the run, and settle the request naming the rooms that stayed empty. Answers
  `HandoffResult { floorPlanUrl, phase, workId, requestId }` (`floorPlanUrl` from `floorHref`).
  **Idempotent: "already handed off" is remembered by that `kind = 'handoff'` request** (any
  state): a repeat answers the same refs with `already: true` and writes nothing. The work row is not
  the record (an agent may log or finish one itself); it is only reused.
