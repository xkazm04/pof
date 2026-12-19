# Project status (the Floor Plan data plane)

WP1 of the Floor Plan (2026-12-17). A game's **project status** is its design decisions, its open problems, the
evidence behind them, its imported assets and an append-only history, all in PoF's SQLite. The owner's LLM agent
onboards a game into it and keeps it current; the Floor Plan page (WP3) shows it; the owner's clicks on that page land
at once AND wait in an **inbox** the agent reads on the owner's next chat message (WP2: the MCP tools and the hook).

This doc covers the data plane only: the wire contract, the store, the rules the snapshot computes, the routes, and
the agent's tools. Floor Plan v2 (2026-12-17) added eight areas in place of ten, **views** (what each room and the
centre hall show, written by the agent as typed blocks), the launch countdown in the meta, and an image route.

## Contract and owners

| File | What it holds |
|------|---------------|
| `standard/packages/contracts/src/dimensions.ts` | `pof.dimensions/1`: the 8 areas and 65 decisions (`DEFAULT_DIMENSIONS`), `parseDimensions`, `extendDimensions` (a genre pack adds decisions; a duplicate id is refused), `orderedDimensions`, `DECISION_STATE_LABELS`, `DIMENSION_RENAMES`, `RETIRED_DIMENSIONS`, `currentDimensionId` |
| `standard/packages/contracts/src/status.ts` | `pof.status-snapshot/4` (`StatusSnapshotSchema`, `parseStatusSnapshot`), the inbox item (`InboxItemSchema`, `parseInboxItem`), the views (`ViewBlockSchema`, `ViewItemStateSchema`, `ViewImageRefSchema`, `StatusViewSchema`, `ViewTargetSchema`, `VIEW_ROOM_MAX`, `VIEW_HALL_MAX`), `MilestoneSchema`, every wire enum, `PROBLEM_IMPACT`, `STATUS_RANKING_RULE`, `readinessPct` |
| `src/lib/game-status/statusDb.ts` | the `gs_*` tables on the shared `getDb()` (`getStatusDb`, `ensureStatusTables`, which also runs the upgrades below) |
| `src/lib/game-status/writes.ts` | every write: validated, one transaction each, a history line each |
| `src/lib/game-status/snapshot.ts` | `buildSnapshot(gameId, now)` |
| `src/lib/game-status/events.ts` | the per-game `status.changed` SSE registry |
| `src/lib/game-status/gate.ts` | the owner-action gate (`x-poof-gate`) over `@/lib/voice/gate` |

Both contract modules are exported from `@pof-std/contracts` and browser-safe.

## Data model

| Table | Key | Holds |
|-------|-----|-------|
| `gs_meta` | `game_id` | pitch, genre, engine, phase, launch_at, launch_label, milestones_json (sorted by date), onboarded_at, updated_at. **A game has a status once this row exists**; any write creates it. |
| `gs_decisions` | `game_id, dimension` | state, answer, proposal, reason, source, decided_by, decided_at. A decision with no row is `open`. |
| `gs_problems` | `game_id, id` | kind, dimension, severity, title, detail, cause, owner, action_json (`ProblemAction`), opened_at, status, fixed_at |
| `gs_evidence` | (rows) | dimension, name, run_ref, checked, passed, at |
| `gs_assets` | `game_id, id` | name, category, stage, licence, source, tool, model, path |
| `gs_history` | autoincrement id | at, who, kind, dimension, from_val, to_val, what. **Append-only**: no code updates or deletes it, and two triggers make the database refuse it. |
| `gs_inbox` | `id` (uuid) | game_id, created_at, kind, dimension, problem_id, payload_json, state, expires_at, settled_at, settled_note |
| `gs_views` | `game_id, target` | room_json, hall_json (each a `ViewBlock[]`, or null), by, updated_at. `target` is an area id or a current dimension id. |
| `gs_production` | `game_id` | body_json (`{ acts, characters, inventory }`, `ProductionSchema` in `@pof-std/contracts` `production.ts`), by, updated_at |
| `gs_work` | `game_id, id` | title, by, state (`running`/`paused`/`done`/`failed`), room, note, started_at, updated_at, ended_at |

All times are ISO-8601 UTC instants; the UI computes ages. Absent values are omitted keys in every wire shape.

### Upgrading a store (the eight-area change)

`ensureStatusTables` runs on every fresh handle and upgrades an existing database in place; each step is a no-op once
applied, so a second open changes nothing:

- `gs_meta.launch_label` and `gs_meta.milestones_json` are added with `ALTER TABLE ... ADD COLUMN` when
  `PRAGMA table_info(gs_meta)` lacks them; `gs_views` is created if missing.
- **Renames.** Ten areas became eight on 2026-12-17: Know-how and quality was folded into the areas it measures and
  Production merged into Ship (`DIMENSION_RENAMES`: `knowhow.tests` -> `tech.tests`, `knowhow.playtest` ->
  `play.playtest`, `knowhow.certification` -> `ship.certification`, `production.*` -> `ship.*`). In one transaction,
  `gs_decisions` rows move to the new id (when a row already exists under the new id, it is kept and the old one is
  deleted), and `gs_problems`, `gs_evidence` and `gs_inbox` have `dimension` rewritten to the current id.
- **Retired.** `knowhow.framework` and `knowhow.rules` left the status (the framework pack and the know-how rules are
  the agent's settings, not decisions). Their `gs_decisions` rows stay and are ignored; a problem, evidence line or
  inbox item on one is re-homed to `RETIRED_DIMENSIONS[id]` (`tech.engine`, `tech.tests`).
- `gs_history` is never touched (append-only; its triggers would abort the transaction). The snapshot maps each
  line's `dimension` on read instead (below).

## Wire values

| Field | Values |
|---|---|
| Decision `state` | `open \| asked \| proposed \| confirmed \| locked \| evidenced \| blocked \| na` |
| Dimension `who` | `ask` (the owner answers) `\| propose` (the agent drafts, the owner confirms) `\| derive` (the agent works it out from the game) |
| `decidedBy` | `you \| <person name> \| Claude Code` |
| Problem `severity` | `blocked \| attention` |
| Problem `status` | `open \| fixed` |
| Inbox `kind` | `answer \| decide-for-me \| move` |
| Inbox `state` | `pending \| applied \| expired \| failed` |
| Area `status` | `na \| blocked \| attention \| asked \| done \| waiting \| partial` |
| Area id | `vision \| play \| story \| systems \| look \| tech \| ship \| rights` |
| View block `type` | `figure \| text \| facts \| chips \| steps \| checklist \| images \| cards \| bars \| swatches \| progress \| tally` |
| View item `state` | `done \| partial \| todo \| failing \| decided \| missing \| info` |

## The writes

The agent's door is `POST .../status/write` `{ op, ...input }`; every op appends history and publishes `status.changed`
after the commit. A refusal is a `WriteResult` error with a status (400 malformed, 404 missing, 409 conflicts with the
stored state, 500 the store failed) and changes nothing. A dimension outside `DEFAULT_DIMENSIONS` is refused. An old id
means its new one (`currentDimensionId`), so `{ dimension: "production.budget" }` writes `ship.budget`; a retired id is
refused with the reason it left (`knowhow.framework left the status on 2026-12-17: the framework pack and rules are
the agent's settings now (...)`).

| `op` | Input | Effect |
|------|-------|--------|
| `writeDecision` | `{ dimension, action, value?, proposal?, reason?, source?, by?, evidence? }` | `action`: `ask` (one decision is asked at a time; the previous one returns to `proposed`/`open`), `propose`, `confirm` (value or the proposal), `change`, `lock`, `na` (reason), `evidence` (`{ name, passed, runRef?, checked? }`; only a settled decision; pass -> `evidenced`, fail -> `confirmed`, a lock stays locked), `block` (reason), `reopen`. `source` is kept when omitted. A `locked` decision refuses every action but `evidence` (409). |
| `openProblem` | `{ id?, kind, dimension, severity, title, detail?, cause?, owner?, action?, by? }` | a new open problem (`id` defaults to `p-<8 hex>`; an existing id is 409) |
| `fixProblem` | `{ id, note?, by? }` | open -> fixed |
| `addEvidence` | `{ dimension, name, passed, runRef?, checked?, by? }` | records a check result without moving the decision |
| `importAssets` | `{ assets: [{ id, name, category?, stage?, licence?, source?, tool?, model?, path? }], by? }` | upsert by id; a re-import of the same records writes nothing (idempotent) |
| `setMeta` | `{ pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones?, by? }` | sets the given fields; the first write onboards the game. `launchLabel` is 1..60 characters ("Steam Next Fest"); `milestones` is 1..8 `{ label, date: YYYY-MM-DD, done? }`, stored sorted by date (the same set in another order is no change) |
| `setView` | `{ target, room?, hall?, clear?, by? }` | sets what a room and the hall show (below); history kind `view-set` |
| `setProduction` | `{ acts?, characters?, inventory?, metrics?, by? }` | `productionWrites.ts`: each part given replaces that part, the rest is kept; the whole is validated as one (every act a character or item names must exist, ids unique, `{ asset }` portraits and item pictures imported, a group's `kind` one of its room's kinds); the same production again is no change; history kind `production-set` |
| `logWork` | `{ id?, title?, state, room?, note?, by? }` | no `id`: a new run (`w-<8 hex>`, `title` required), `planned` or started; `id`: moves it. `done`/`failed` set `ended_at`. A history line (`work-logged`) when a run starts and when its state changes, never for a note alone |
| `recordMetric` | `{ id, label?, kind?, value, unit?, target?, better?, device?, note?, at?, by? }` | `productionWrites.ts`: one tech indicator as just measured, stored in the production's `metrics`. A new id needs `label` and `kind` (stack, perf, size, quality); a known id keeps what is not given and its previous numeric value moves into `history` (last `METRIC_HISTORY_MAX` = 30). A history line (`production-set`) only on the first record and when the indicator crosses its target |

### Views

A view is what the agent wants the Floor Plan to draw for one **target**: an area id (its room at rest, and the hall
when that room is open) or a dimension id (the hall when that decision is open, e.g. a cast sheet for `story.cast`).

- `room` (area targets only; a dimension target with a room is refused) holds 1..`VIEW_ROOM_MAX` (3) blocks; `hall`
  1..`VIEW_HALL_MAX` (12). Give `room`, `hall` or both; the view is **replaced whole**, never merged. `clear: true`
  (alone) deletes it; clearing nothing is a no-op success.
- Blocks are validated by the contract (`ViewBlockSchema`): a refusal carries the zod path and message word for word
  (`room.0.value: Too big: ...`, `hall.0.items.0.color: must be #rrggbb`).
- The block vocabulary: `figure`, `text`, `facts`, `chips`, `steps` (cycle or spine), `checklist`, `images`, `cards`,
  `bars`, `swatches`, and the scope and measure blocks:
  - `progress { unit, built, designed?, estimate, estimateMax?, firm?, verb?, parts?, was?, wasOn? }`: how far toward a
    whole. `verb` names the solid part when it is not "built" ("recorded", "playtested"). `parts` (1..12, play order)
    splits the same scope per act or world, each `{ label, built, designed?, estimate }`. `was` + `wasOn` (a
    `YYYY-MM-DD`) keep the previous estimate, so the page shows the scope's drift. `built <= designed` is refused
    otherwise, in the block and in every part.
  - `tally { unit?, verb?, items }`: designed vs built per group (up to 24 items), each item with an optional
    `estimate` (how many the group should hold in the end) and up to 16 `entries`, each with a one-line `note`.
  - `trend { unit, label?, better: up|down, target?, points }` (new 2026-12-18): a measured value over time, 2..90
    points `{ at: YYYY-MM-DD, value, fail? }`. Poof computes the newest value, its age, the distance to `target` and
    the direction over the series (`blocks/trendModel.ts`); the agent writes points, never a verdict.
  - `asks { items }` (new 2026-12-18): 1..6 `{ question (<= 160), unlocks (<= 120), dimension? }`, what the agent needs
    from the owner to estimate or fill the room, each saying what its answer unlocks; `dimension` links the decision the
    answer lands on. Drawn only in an open room's side column, never in a room at rest.
- The agent never restates what Poof derives (below, "What Poof derives"): decision counts, problem lists, evidence
  age, recent changes, the ship timeline. The guide tells it to write `asks` for what it cannot estimate instead of
  inventing a number.
- Images are `{ asset: <id> }` (an id in `gs_assets` for this game; unknown ids are refused, all named) or
  `{ path: <relative> }` (the contract allows only a relative .png/.jpg/.webp/.gif path with no `..`). Poof serves
  both through the image route below. A `{ path }` is not checked for existence at write time; the route 404s.
- A renamed target means its new id; a retired or unknown one is refused. Writing the same view again (same blocks,
  same `by`) changes nothing and appends no history.
- History: `View set: Engine and tech (room 2 blocks, hall 5 blocks)` or `View cleared: ...`, with `dimension` set for a
  decision target. Like every write, the first one onboards the game.

## The click -> inbox -> agent loop

1. The page fetches `GET .../status/gate` (browser only) and holds the token.
2. A click posts `POST .../status/actions` with `x-poof-gate: <token>` and `{ kind, dimension? | problemId?, value?, choice? }`.
   `recordOwnerAction` commits, in **one transaction**: the decision change, an `owner-action` history line, and a
   `pending` inbox item (`expires_at` = now + 7 days). A still-pending item for the same decision (or problem) is
   settled `failed` with the note `superseded`, so exactly one click per target waits.
   - `answer` + dimension + `value`: the owner's answer, `confirmed` (a locked decision stays locked), decided by `you`.
   - `answer` + problemId + `choice`: one of the problem's `action.choices` labels; the problem itself is unchanged.
   - `decide-for-me`: with a proposal, the proposal is confirmed (decided by `Claude Code`); without one, only the inbox item.
   - `move` + dimension + `value` in `open | confirmed | locked | na`: the owner moves the decision.
3. `status.changed` reaches the page over SSE; it re-reads the snapshot.
4. On the owner's next chat message the agent reads `GET .../status/inbox?state=pending`, acts, and settles each item
   with `POST .../status/inbox/ack` `{ id, state: applied | failed, note }`. An item that is already settled is never
   overwritten: 409 `already settled by <the agent | a newer click | expiry>: ...`.
5. `expireInbox(now)` is a **write**: overdue pending items become `expired` with a history line. The snapshot, the
   inbox list and every ack run it first, so an expired click can never be acked back to life.

## The snapshot rules

`buildSnapshot(gameId, now)` (all from the tested generator, so the page shows what the golden-path rounds measured):

- **Effective state** (derived, never stored): an open `blocked` problem shows its decision as `blocked`; any open
  problem on an `evidenced` decision shows it as `confirmed`. Fixing the problem restores it with no second write.
- **Readiness** over the decisions that apply (every state but `na`): settled = confirmed + locked + evidenced,
  proven = evidenced, `pct = readinessPct(settled, proven, total)` = (settled + proven) / (2 x total), rounded half to
  even (Python's `round`; checked against it over 125k cases).
- **Ranking** of open problems: blocked before attention, then `PROBLEM_IMPACT` by kind (a kind not in the table ranks
  last), then oldest first, then id. The rule string is `ranking`.
- **Dominant**: the rank-1 problem; else the first `asked` decision; else the first `open` decision whose `who` is `ask`,
  in `orderedDimensions` order (area, then project size, then set order). Absent when none.
- **Areas**, first match: `na` (nothing applies), `blocked`, `attention` (an open problem in the area), `asked`, `done`
  (nothing open, proposed or blocked), `waiting` (nothing settled), `partial`.
- `history` is the newest 200 lines; `inbox` is `{ pending, oldestPendingAt? }`; `assets` is counted by stage and category.
- **Ids** (`wireDimension`): every dimension read from the store (history lines, problems, evidence, inbox items) is
  shown as its current id: a renamed id as its new one, a retired id as its home. History rows keep the id they were
  written with; only the snapshot maps them, so every line stays a valid `DimensionId` of the set. A problem's `area`
  comes from the current set.
- `views`: one entry per `gs_views` row, keyed by target (`{}` when none). A row whose JSON no longer parses, or no
  longer passes `StatusViewSchema`, or whose target left the set, is skipped, never fatal.
- `meta.launchLabel` and `meta.milestones` (omitted if the stored JSON no longer parses).

Deferred from the tested snapshot: team, palette, per-decision contents (they arrive as views), activity, viewer, the
scenario's tags/perspective/complexity/mentality/stores, the day counters, a blocker's root dimension.

## Routes

| Method | Route | Guard | Behaviour |
|---|---|---|---|
| GET | `/api/games/[gameId]/status` | - | the snapshot; 404 envelope when the game has no status |
| GET | `/api/games/[gameId]/status/stream?after=<seq>` | - | SSE: `{ type: 'status.changed', gameId, at, seq }` frames with `id:`, a heartbeat every `UI_TIMEOUTS.sseKeepalive` |
| GET | `/api/games/[gameId]/status/gate` | browser fetch | `{ token, expiresAt }` (10 min) |
| POST | `/api/games/[gameId]/status/actions` | browser fetch + `x-poof-gate` | `recordOwnerAction`; `{ inboxId, snapshotAt, supersededId? }` |
| POST | `/api/games/[gameId]/status/write` | `requireOperator`; the game resolves (`resolveGame`) | `{ op, ... }` as above |
| GET | `/api/games/[gameId]/status/inbox?state=pending` | `requireOperator` | `{ items: InboxItem[] }`, oldest first |
| POST | `/api/games/[gameId]/status/inbox/ack` | `requireOperator` | `{ id, state, note?, by? }` |
| GET | `/api/games/[gameId]/files/image?asset=<id>` or `?path=<relative>` | - | one image from the game's folder (below) |

All answer the `apiSuccess` / `apiError` envelope, except the image route's success, which is the image bytes.

### The image route

`GET /api/games/<id>/files/image?asset=<encodeURIComponent(id)>` or `?path=<encodeURIComponent(relative path)>`
(exactly one). It is the only route that serves a game's files, and it serves images only:

- the game must resolve (`resolveGame`) and have a root on disk (`gameRootFor`: the `POF_GAME_ROOT_<ID>` override, a
  built-in's `engine.root`, or a registered game's folder); otherwise 404;
- `asset` looks up `gs_assets` for this game and uses its `path`, else its id (an asset id is its repo-relative path);
  an unknown asset is 404;
- a `path` must be relative (absolute, drive-letter and UNC paths are 400); a `..` segment, a path that leaves the root
  after `path.resolve`, or a file whose `realpath` (links followed) is outside the root's `realpath` is 400;
- only `.png .jpg .jpeg .webp .gif`, at most 8 MB (else 400); a missing file is 404;
- the bytes are streamed with the extension's `Content-Type` and `Cache-Control: private, max-age=300`.

**Gate limit:** the page token is the Voice room's token (`@/lib/voice/gate` mints one shape for both), so a token
minted for either page passes the other's gate. Both are owner pages behind the same browser-fetch check; the gate stops
the CLI and the agent's tools, not a local process that forges browser headers.

## Tests

`src/__tests__/lib/game-status/` (writes: the one-transaction click with a forced failure, superseding, ack twice,
expiry as a write, append-only history, validation; snapshot: two hand-built readiness/ranking cases; views: `setView`
round trip, zod refusals, unknown assets, replace/clear, a corrupt row skipped, the meta countdown, renamed and retired
ids; migration: a /3-era in-memory store upgraded on first open, idempotent; imageRoute: a temp game folder with
`..`, absolute, link-escape, extension, size, unknown asset and unknown game refusals; routes: envelope smoke tests)
and `standard/packages/contracts/test/{dimensions,status}.test.ts`.

## Agent side (WP2)

The owner's own Claude Code session reaches the data plane through pof-mcp's `status` group
(`tools/pof-mcp/src/tools/status.ts`). Every tool is a thin call to one route above; pof-mcp imports no app code.
It mirrors `STATUS_WRITE_OPS`, `DECISION_ACTIONS`, `GAME_ID_PATTERN`, the eight area ids, the view block types and
the view limits, and `tools/pof-mcp/src/status.test.ts` fails when a mirror drifts from its source file.

| Tool | Route | What it adds |
|---|---|---|
| `poof_status_guide` | none | the onboarding and upkeep procedure, as instructions to the agent, including "Views: what the rooms and the hall show" (a room view for each of the eight areas from the game's own facts, the block catalogue, honest labels, the countdown) |
| `poof_game_register {root}` | `POST /api/games` | registers the folder holding `pof.game.json` |
| `poof_status_get {gameId, dimension?}` | `GET .../status` | a bounded summary: no decision map, no history, no view blocks (only `views: { targets, roomsMissing }`), lists capped at 40 with the rest counted; `dimension` returns one decision in full |
| `poof_status_write {gameId, op, ...}` | `POST .../status/write` | none: a passthrough; a refusal is the route's message word for word |
| `poof_inbox {gameId}` | `GET .../status/inbox?state=pending` (+ the snapshot, for names) | each click phrased as `said` + `todo`; never acks |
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

## The page (Floor Plan v2)

`src/components/layout-lab/game/floorplan/`, mounted by the cockpit for a registered game (`FloorPlan`). The design
target is the "Floor Plan v2 · RTAI" page of the Poof design canvas (five boards drawn with a real game's data).

- **One screen.** At 1440x900 and up the plan fits the cockpit with no page scroll: the rooms are compact tiles, the
  hall takes the height left and scrolls inside itself (a column of it, or the open room's body). Below that (a narrow
  container stacks the rooms two by two) the page scrolls instead.
- **Rooms are a presentation over the areas** (2026-12-19, owner's direction: play, systems, ship and rights are
  metadata that moves rarely; character coverage and live agent work are what a developer needs daily). `PLAN_ROOMS`
  (`@pof-std/contracts` `production.ts`): Vision, Story, Characters, Daily run over the hall, Art, Sound, Tech under
  it. Vision gathers the vision, play, systems, ship and rights decisions; look's go to Art, and `ROOM_OF_DIMENSION`
  moves `story.cast` and `look.animation` to Characters, `look.music`, `look.sfx` and `story.dialogue` to Sound
  (`PlanDecision.room`, `planRoomAreas` in `model.ts`). Decision ids never change. **Every room has one general
  source** (`PlanRoomDef.source`, 2026-12-19 round 2, so every game gets the same rooms with nothing game-specific in
  the UI): Vision the agent's views and the charter; **Story the acts** (`ProductionActSchema`: minutes, summary and
  `beats`, each a quest or story beat with its state); Characters the characters; **Art and Sound the inventory
  sorted by kind** (`ART_KINDS`: environments, props, weapons, hud, marketing, effects, other; `SOUND_KINDS`: music,
  sfx, ambience, voice, other; a group names its `kind`, an art item its `image`); **Tech the indicators**
  (`TechMetricSchema`, written by `recordMetric`); Daily run `snap.work` plus the history (`productionModel.ts`, pure:
  every count and verdict is derived from the items, never from a stated total; an indicator is met, near (within
  10 %), missed or untargeted from `target` + `better`). At rest: Story the act spine as cells filled by beats built,
  the current act outlined; Characters a dot matrix (a column per character, a row per facet: done solid, partial
  half, to do outlined, unplanned dashed) and "N/M complete"; Art a filmstrip (the first picture of each kind); Sound
  three kind tracks and "done/total"; Tech up to four headline indicators with their met mark; Daily run "N running"
  with a live dot (a running run silent for `WORK_QUIET_MS` = 2 h is drawn as quiet), the newest run and a 7-day
  activity column chart.
- **The plan** (`plan/`, `room/`): the first half of the rooms over the hall and the rest under it; no key under them.
  A room at rest is a tile whose **label sits on its top wall** (2026-12-19: a header row inside the tile was mostly
  empty space): its name, what waits on the owner **in words**, only when non-zero (`badgesOf` in
  `planModel.ts`: "1 needs you" = problems only a person can move plus decisions asked of the owner, solid amber
  outline; "1 to review" = the owner's thoughts with a part waiting for review, heavier dashed outline; "2 working" =
  thoughts the agent works now (running or merging), with a live dot; "4 to confirm" = drafts, dashed outline; in
  that order; the two thought badges list each thought and its current part as their `title`; the decision counts
  are the hover text and the room button's name, which also carries every badge's words),
  and **one** block of its view (`restBlockOf`: the most visual, progress > tally > trend > figure > steps > bars > swatches >
  images > checklist > cards with pictures; a tally only when a group has something designed), drawn in the `room`
  density of `blocks/`: a scope track with "9 of ~274 min built", act tiles with "built/designed", a big number, a loop
  of stations, a route as one bar with "N of M built", a mini column chart, a colour strip, thumbnails, a meter with
  "N of M ready", portraits). The old decision segbar, the problem keynote in the room head and the key strip
  (2026-12-18) were dropped: unreadable at that size and they said nothing the words do not. Text, facts, chips and asks never draw at rest; a room with
  nothing drawable shows its decisions' marks (and "Claude Code has not drawn this room yet" when it has no view).
  Nothing is cut mid-word: what does not fit is dropped to the hover text and the screen reader. Settled rooms get
  heavy walls; the open room keeps its walls (a heavy outline buried the label), its label turns solid navy, and its
  door, in the middle of the wall that faces the hall, is drawn open into it.
- **Scope blocks** (`blocks/ProgressBlock.tsx`, `TallyBlock.tsx`, pure `scopeWords.ts`, `floorplan-scope.css`).
  `progress { unit, built, designed?, estimate, estimateMax?, firm?, label? }` is one track on one scale: built solid,
  designed-but-unbuilt hatched (`designed` includes `built`), the estimated rest outlined, an `estimateMax` range
  dotted, and a dashed end unless `firm` (the words say "~274" / "~250-300" / "274"); past the estimate it says the
  scope grew. `tally { unit?, items: [{ label, designed, built, state?, note?, entries? }] }` is a tile per group
  (quests per act) with a cell per designed thing, built solid; a group with `designed: 0` is not drawn. Room: up to
  five tiles ("+N" beyond) and the total; hall: a grid of cards with the note and each entry by state. The contract
  refuses `built > designed` in both. The 2026-12-18 fields: a progress's `parts` give the track a segment per part
  sized by its estimate (the hall lists them as rows), `was` + `wasOn` show the drift ("was ~240"), `verb` renames the
  solid part; a tally item's `estimate` reads "5 designed of ~9", and an entry's `note` is its one detail line.
- **Trend and asks** (`blocks/TrendBlock.tsx` over the pure `blocks/trendModel.ts`, `blocks/AsksBlock.tsx`). A trend
  is a line over its dated points with the `target` as a rule; `readTrend` derives the newest value, its age against
  `asOf` (stale past `STALE_DAYS`), whether it meets the target in the `better` direction, and the direction over the
  series (mean of the last third vs the first). An `asks` block closes an open room's view: each question with
  what it unlocks, and, when it names a decision, that decision's state and a button that opens it to answer in place.
- **What Poof derives** (no clock: every age is against `asOf`; the agent never writes these). The **milestone line**
  (`pulseModel.ts` `timelineOf`, `blocks/MilestoneLine.tsx`), drawn in Vision (which holds ship): `meta.milestones`
  from the first milestone (or onboarding) to `meta.launchAt`, today's place, the next one, and a past-date milestone
  not done said as late in words. The per-area pulse band (2026-12-18) left with the room redesign: the room's
  Decisions button says what waits, and the Daily run room shows the activity.
- **The hall** (`hall/`): a slim one-line header (live, readiness as a meter, the countdown to `meta.launchAt` with
  `meta.milestones`; no game title, the app's top bar names the game; engine, phase, genre and pitch are its hover
  text). The drawn plan also drops the Cockpit's title + "where it stands" strip: `FloorPlan`'s `intro` prop heads only
  its loading, no-status and error states, so the plan takes the height. Nothing open: **What needs you** in two columns:
  the headline is the owner's own move (the first blocker that needs a human, else the dominant question) with one
  line of cause and its actions (what each choice leads to is the button's hover text and described-by line; the
  long detail opens behind **Details**); when the owner has no move it says **Nothing needs you right now** (Claude
  Code's problems are never presented as theirs) and leads with the drafts. Under it the drafts as a list with quick
  **Confirm / Change** per row (`hall/DraftList` + `hall/QuickDecide`, a draft cut at a word boundary with "Show
  all"), then **Since your last visit** (history newer than the browser's `poof.floorplan.lastVisit.<gameId>`, grouped
  by kind); beside it the two lanes "Your move" (each choice a button) and "Claude Code's move" (a row whose decision
  is still a draft carries a quiet Confirm draft / Change). A quick button posts the same body as the decision sheet's
  control (`useActionRunner` → `act`), so it lands in the inbox the same way; a row whose click is pending says
  "Waits for Claude Code". Anything open has a slim breadcrumb. A room open (`hall/RoomHall.tsx`) has no side column (2026-12-19:
  it took a third of every hall) and no line of tags under its breadcrumb (round 2): **`hall/HallActions.tsx`** sits
  at the breadcrumb's right, "Review N drafts" and "Decisions n" (with a mark per problem and per question), which
  opens the third layer with the room's problems and questions (each opens its decision) and every decision as chips.
  Then the body at full width, by what draws the room: Vision the **charter** (`hall/CharterHall.tsx`: the scope track and the launch line,
  compact, then one card per gathered area with each decision as one line, its mark, label and answer or draft
  clipped; an area with a hall view has "Detail"); Story the **spine** (`production/StoryHall.tsx`: every act in one
  thin panel with its minutes and beats built; under it the chosen act, the first not done by default, with its
  summary and its beats as bullet rows; world, canon and bosses are not drawn, the canon is static and the bosses are
  characters); Tech the **indicator dashboard** (`production/TechHall.tsx`: the stack as chips, then performance,
  build size and tests as tiles with the value, the target and its mark, the change and a sparkline; a kind measured
  on several devices is a table with a column per device; shipping is Vision's); Characters the **cast per act** (`production/CastHall.tsx`: the cast summary per facet, then
  one band per act a character first appears in, in play order, the unplaced last, each a grid of tiles with portrait,
  three facet tracks and a complete mark); Art and Sound the **inventory by kind** (`production/InventoryHall.tsx`: a
  shelf per kind with its track; Art a gallery of picture tiles, a dashed "no picture yet" slot where none is written,
  Sound rows); Daily run **rows**, not cards (`production/RunHall.tsx`: Now, Planned, Finished this week, one bullet
  row each with its room and when; notes and commit ids open in the third layer) beside the newest history lines by
  day. **The third layer** (`production/FpModal.tsx`, the shared `Modal`
  portalled into the themed lab root inside `.fp-pop`, which carries the plan's tokens): a character's checklist per
  facet with notes, an art or sound item with its picture large, group, act and note, an indicator's source and history, a run's note and times, an area's hall view, all of a
  room's decisions. **Review** steps through the room's drafts. A decision open: its own
  `hall` view under a compact decision strip (its problems beside it), else the decision sheet (the decision, its
  draft and options on the left; where it came from, its problems and its history, folded, on the right). Review is
  one draft at a time, filling the hall like a /decide question (2026-12-19, `hall/Review.tsx` + `ReviewDraft.tsx` /
  `ReviewGallery.tsx` / `ReviewQueue.tsx`, `floorplan-review.css`): a kicker (mark, area › decision), the question as
  headline, the draft cut by `draftParts` (first sentence as the lead, the rest and any inline "(1) (2)" list as
  points) and drawn through /decide's `OptionBullets` with its tone markers, scrolling inside its own block; when the
  Studio explores it, the round as a gallery beside the text (thin hall tiles on /decide's reading order, since
  `VariantTile` needs the full variant and its verdict / note state: a row of up to four equal tiles, five or six as
  two rows of three, picture heads one height; **Pick this** = the /decide submit body, every Pick disabled while one
  is in flight; **Focus** = the variant large in `FpModal`, a spike live there), and the winner large with "Picked B ·
  round n" once picked. Under both, one row of the decision controls (`DecisionControls`, same posts) and a quiet meta
  line (source, who, when, evidence). The queue is a foldable rail (one line per draft: mark, name, room via
  `roomLabel(d.room)`, a 28 px picture from the pick or the round). The page never scrolls; an overfull round or a long
  draft scrolls inside itself. Enter confirms and steps on, arrows step, Escape closes (a Focus dialog first). Escape
  steps back one level everywhere.
- **The Decision Studio's pictures in the hall** (2026-12-19, spark decide-to-floor-plan): `hall/useStudioMedia.ts`
  reads `GET /api/games/<id>/studio/media` (`pof.studio-media/1`, wire types in `@/lib/decision-studio/media.ts`) once
  per game and status version (a module cache keyed by game, so every hall part shares one read; it reads again when
  the snapshot's `asOf` moves, i.e. on each `status.changed` re-read, or after a pick). Loading and every failure are
  "no media": the hall stays text, silently. A decision whose exploration is **picked** shows `hall/StudioThumb.tsx`:
  the picked variant's first image as a 16:9 cover (96 px on the decision page, 40 px in a draft or charter row), a
  "Live" chip for a spike with no still, the chip "Picked B · round 3" and **Open in Decide** (`decideUrls.decide`); in
  a row a text pick draws nothing (the row already says the answer). One still **exploring** shows
  `hall/VariantStrip.tsx`: up to six tiles of the newest round (image or kind glyph, label, summary clipped; compact in
  rows); a tile opens the variant in `FpModal` (image large, or the spike in the same `sandbox="allow-scripts"` frame
  as /decide's `SpikeFrame`), its summary as Markdown blocks, **Pick this** (posts `{ explorationId, verdicts: [],
  pickVariantId }` to `/studio/submit` with a fresh `x-poof-gate` token, exactly what /decide sends for a pick with no
  note; off while in flight) and Open in Decide. Draft and question text in the hall goes through /decide's parser
  (`inlineMarkdown.tsx`, `OptionText` `BodyBlocks`); charter rows are buttons, so they show its plain text
  (`plainInline`). The top move's controls run through `useOnceRunner`, a synchronous in-flight guard over
  `useActionRunner`, so one click posts once.
- **The owner's thoughts** (2026-12-19, spark floor-plan-dispatch; `floorplan/thoughts/`, `floorplan-thoughts.css`;
  wire in `@pof-std/contracts` `dispatch.ts`, `snap.thoughts`). **Thought** at the right of the hall header
  (`ThoughtButton`) opens the composer in `FpModal` (`ThoughtComposer`: the kind as a radio group of chips from
  `THOUGHT_KINDS`, character first; "What should Claude Code work on?"; Send off while empty or in flight; a refusal
  stays in the dialog with the server's reason and Retry). On success the dialog closes and the header says
  "Sending… <first words>" until the snapshot carries the thought. The pure `thoughtModel.ts` derives what a room
  works on (running / applying), what waits for review, what is stuck (stuck / interrupted / failed), the words
  ("Part 2 of 3: Animations", "Waiting for you: Quest outline") and the parts timeline. Rooms carry the two badges
  above (`badgesOf`, `Room.thoughts`). An open room with live thoughts has a thin **Working on** strip under its
  breadcrumb (`ThoughtLine`: state mark, title, part or reason, since when; a line opens the thought). Home shows
  **Ready for your review** above the drafts, only when something waits (`ReadySection`: thoughts in review, then
  stuck / interrupted / failed ones with their reason; Resume on stuck and interrupted, Open on all); it sits in the
  home's main column, which scrolls inside the hall, so the landing keeps its one screen (the drafts list shows one
  row fewer while it is there). **The thought hall** (`ThoughtHall`, selection kind `thought`, Escape returns to the
  home or room it was opened from): breadcrumb "What needs you › <room> › <title>", the kind, the state in words and
  the owner's own text (folded after three lines), the parts as a timeline (title, "you review" / "runs without
  you", state; an earlier part opens read-only), then the part's items (`ThoughtItems`): text as Markdown through
  /decide's `BodyBlocks`, a picture through `ViewImage`, audio as its path, the files changed as a list, and a
  `pick` item's variants from the Decision Studio (`useStudioMedia`, found by `explorationId`) as Studio tiles whose
  **Pick this** posts the thought's review pick, not the Studio's submit. On a part in review: **Approve**, **Send
  back** (a note is required) and the picks; a stuck or interrupted thought shows its reason with **Resume**; any live
  thought can be cancelled behind a `ConfirmDialog`. Every move (`useThoughtMoves`) posts to
  `/api/games/<id>/thoughts[/<tid>/{review,cancel,resume}]` with a page token minted for the click from
  `/status/gate` as `x-poof-gate` (the Decision Studio's `postSubmit` approach); nothing on screen changes until the
  snapshot does.
- **For the agent:** the guide's Rooms, Production and Daily run sections say which room draws what, how to write the
  production (`setProduction`, every state from a file) and to log each lane or task with `logWork`. The views section says a room draws ONE block at rest (write it as one visual block) and
  the detail belongs in the hall. `VIEW_ROOM_MAX` stays 3, so views written before stay valid. Since 2026-12-18 it
  also carries a content model per area (vision: a playtime `progress` with `parts` per act and `was` when the
  estimate moved; play: the loop cycle and a playtest tally; story: quests per act as a `tally`; systems: a checklist
  with tests as evidence; look: palette swatches, then a recorded-assets progress; tech: a frame-time `trend` once
  dated runs exist, else the production checklist; ship: Poof's own timeline from `meta.milestones`, a store
  checklist; rights: a provenance trend or the rights checklist), the rule "never restate what Poof derives", and
  "ask, never invent": an `asks` block in each hall for what the agent cannot estimate.
- Every click still posts to `/status/actions` with the page's gate token, and lands in the inbox as before.
- **Development only: two query flags** on `/layout?v=cockpit` (`useDevStatus.ts`; the modules live in
  `floorplan/dev/` and are reached by one dynamic import of `dev/devStatus.ts`, only when
  `process.env.NODE_ENV !== 'production'`, so a production build never imports them). `?fixture=deep` draws the plan
  from a **synthetic** projection of the game about eight months in (`dev/deepFixture.ts` over
  `deep-projection.json`): clicks are off and a note says every number is invented. `?views=preview` draws the live
  status with the views the game's agent WOULD write under the current guide (`dev/previewViews.ts`
  `PREVIEW_VIEWS` + `withPreviewViews`, built from RTAI's real facts, unknowns as `asks`) laid over the live ones in
  the page only: nothing is stored. `src/__tests__/components/floorplan/preview-views.test.ts` holds every preview
  view to `StatusViewSchema`.
