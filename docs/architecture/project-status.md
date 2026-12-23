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
| `gs_production` | `game_id` | body_json (`{ acts, characters, inventory, metrics, economy?, achievements? }`, `ProductionSchema` in `@pof-std/contracts` `production.ts`), by, updated_at |
| `gs_work` | `game_id, id` | title, by, state (`running`/`paused`/`done`/`failed`), room, note, started_at, updated_at, ended_at |
| `gs_floor_structure` | `game_id` | body_json (`pof.floor-structure/1`: the agent's override of the plan's derived areas), by, updated_at (`setStructure`) |
| `gs_lore` | `game_id` | body_json (`pof.lore/1`: the story world's coverage, the lore recipe's output), by, updated_at (`setLore`) |
| `gs_survey` | `game_id` | body_json (`pof.survey/1`: top-down zone and arena captures), by, updated_at (`setSurvey`) |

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
| `writeDecision` | `{ dimension, action, value?, proposal?, reason?, source?, by?, evidence? }` | `action`: `ask` (one decision is asked at a time; the previous one returns to `proposed` with a draft, else to the state it was asked from), `propose`, `confirm` (value or the proposal), `change`, `lock`, `na` (reason), `evidence` (`{ name, passed, runRef?, checked? }`; only a settled decision; pass -> `evidenced`, fail -> `confirmed`, a lock stays locked), `block` (reason), `reopen`. `source` is kept when omitted. A `locked` decision refuses every action but `evidence` (409). |
| `openProblem` | `{ id?, kind, dimension, severity, title, detail?, cause?, owner?, action?, by? }` | a new open problem (`id` defaults to `p-<8 hex>`; an existing id is 409) |
| `fixProblem` | `{ id, note?, by? }` | open -> fixed |
| `addEvidence` | `{ dimension, name, passed, runRef?, checked?, by? }` | records a check result without moving the decision |
| `importAssets` | `{ assets: [{ id, name, category?, stage?, licence?, source?, tool?, model?, path?, media? }], by? }` | upsert by id; a re-import of the same records writes nothing (idempotent). **Media facts are measured at import** (`mediaFacts.ts` `withMeasuredMedia`, before the write): a GIF's per-frame ms, duration, size and a frame strip (`~/.pof/games/<id>/strips/<path>.strip.png`, `sharp`), an audio file's duration and `PEAK_BUCKETS` (200) peaks (`ffmpeg`). A measured key replaces the agent's; a file Poof cannot read keeps the agent's values and is named in the answer's `mediaFacts.unmeasured` |
| `setMeta` | `{ pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones?, by? }` | sets the given fields; the first write onboards the game. `launchLabel` is 1..60 characters ("Steam Next Fest"); `milestones` is 1..8 `{ label, date: YYYY-MM-DD, done? }`, stored sorted by date (the same set in another order is no change) |
| `setView` | `{ target, room?, hall?, clear?, by? }` | sets what a room and the hall show (below); history kind `view-set` |
| `setProduction` | `{ acts?, characters?, inventory?, metrics?, economy?, achievements?, by? }` | `productionWrites.ts`: each part given replaces that part, the rest is kept. `economy` (`EconomyEntrySchema[]`, up to 60): the economy's items beside its decision cards, each quoting the sentence it is read from (`quote` + `source`), `into`/`from` naming a currency of the list, `value` only when a source states one; `achievements` (`AchievementsPartSchema`): the game's achievements with three stage states each (icon, conditions, implemented), the `basis` sentence per stage and an optional quoted `planned` total; the whole is validated as one (every act a character or item names must exist, ids unique, `{ asset }` portraits and item pictures imported, a group's `kind` one of its room's kinds); the same production again is no change; history kind `production-set` |
| `logWork` | `{ id?, title?, state, room?, note?, by? }` | no `id`: a new run (`w-<8 hex>`, `title` required), `planned` or started; `id`: moves it. `done`/`failed` set `ended_at`. A history line (`work-logged`) when a run starts and when its state changes, never for a note alone |
| `setStructure` | `{ groups, areas, reason, by? }` or `{ clear: true, reason }` | `floorWrites.ts`: the plan's area structure (`pof.floor-structure/1`) replacing the derived default, whole; `clear` returns to the default; history kind `structure-set` |
| `setLore` | the `pof.lore/1` document (the body), `by?` | `floorWrites.ts`: the lore document, whole (the codex room and the Stripboard read it); history kind `lore-set` |
| `setSurvey` | `{ items: [...] }` (`pof.survey/1`), `by?` | `floorWrites.ts`: the map captures, whole; every `file` must exist in the game root or `~/.pof/games/<id>/`; history kind `survey-set` |
| `recordMetric` | `{ id, label?, kind?, value, unit?, target?, better?, device?, note?, at?, by? }` | `productionWrites.ts`: one tech indicator as just measured, stored in the production's `metrics`. A new id needs `label` and `kind` (stack, perf, size, quality); a known id keeps what is not given and its previous numeric value moves into `history` (last `METRIC_HISTORY_MAX` = 30). A history line (`production-set`) only on the first record and when the indicator crosses its target |

### Views

> **Stored, not drawn (checked 2026-12-23).** The Floor Plan that draws blocks was replaced on 2026-12-21, and no code of
> the current page (`src/components/floor/`, `src/lib/floor/`) reads a view. The write, the contract, the history and the
> snapshot field below still work. The sentences about where a block appears describe the replaced page.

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
    the direction over the series; the agent writes points, never a verdict.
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
2. A click posts `POST .../status/actions` with `x-poof-gate: <token>` and `{ kind, dimension? | problemId? | gate?, value?, choice?, draft?, seen? }`.
   `recordOwnerAction` commits, in **one transaction**: the decision change, an `owner-action` history line, and a
   `pending` inbox item (`expires_at` = now + 7 days). A still-pending item for the same decision (or problem) is
   settled `failed` with the note `superseded`, so exactly one click per target waits.
   - `answer` + dimension + `value`: the owner's answer, `confirmed` (a locked decision stays locked), decided by `you`.
   - `answer` + problemId + `choice`: one of the problem's `action.choices` labels; the problem itself is unchanged.
   - `recheck` / `reviewed` + `gate` (`evidence-<row>` or `judge-<catalog>`, the tail of the check's Hall id): the
     owner's answer to a failed check. The stored result never changes. The item's `payload.gate` names the check, a
     newer click on the same check replaces a pending one, and an answer on its decision does not. Refused 409 when
     the check has a newer result (`seen` = the judged time the page showed). In the Hall a recheck is with the agent
     until it is settled, then the check waits for the owner again; a review closes it until a newer failure.
     The Hall's list asks for all stale reviews at once (after a dialog that names them): one `recheck` for each.
     `poof_inbox` phrases both for the agent.
   - `decide-for-me`: with a proposal, the proposal is confirmed (decided by `Claude Code`); without one, only the inbox item.
   - `move` + dimension + `value` in `open | confirmed | locked | na`: the owner moves the decision. Confirming a
     proposed decision makes its draft the answer, also when an earlier answer is still stored. `draft` is the text the
     owner read: when the stored draft is another one the click is refused (409) and nothing is changed.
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
| GET | `/api/games/[gameId]/files/media?path=<relative>` | - | one media file (image, GIF, audio, video) from the game root or `~/.pof/games/<id>/`, Range supported, at most 64 MB (`serveMedia`, `src/lib/floor/read/media.ts`) |
| GET | `/api/games/[gameId]/floor` | - | `FloorL0`: the plan (derived areas + the `setStructure` override, the Hall's figures) |
| GET | `/api/games/[gameId]/floor/l1/[room]` | - | `FloorL1`: one room's collection, or `null` when no source fills it (a missing room is an absence, not a 404) |
| GET | `/api/games/[gameId]/floor/l2` | - | `FloorL2Index`: which L1 rows open which record pages |
| GET | `/api/games/[gameId]/floor/l2/[kind]/[key]` | - | `FloorL2`: one record page, with `mediaFacts` keyed by media path when ingest measured any |
| GET | `/api/games/[gameId]/floor/lore` | - | `FloorLore` from `gs_lore`, or `null` |
| GET | `/api/games/[gameId]/floor/hall` | - | `FloorHall`: decisions, Studio explorations, voice casting, operations, agents |
| GET | `/api/games/[gameId]/floor/theme` | - | the game repo's `pof.theme.json` (`PofTheme`), or `null` (the universal theme) |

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

## The page (Floor Plan v2, ported 2026-12-21)

`src/components/floor/` (client) over the read models in `src/lib/floor/` (server, pure derivations), the port of the
owner-approved prototype (`docs/architecture/floorplan-v2-port.md`). The cockpit's Overview tab renders `FloorApp` for
**every** game, built-in or registered, at `/` and `/layout?v=cockpit&g=<id>` (owner decisions 1 and 7); a registered
game whose folder or manifest broke shows its reason instead. There is no flag: the old Floor Plan
(`layout-lab/game/floorplan/`), the built-in Blueprint cockpit and the `/decide` page were deleted in the same change.

- **One URL encoder** (`src/lib/floor/url.ts`): `&at=<room>`, `&at=<room>/<kind>:<key>`, `&at=hall[/<kind>:<id>]`;
  `floorHref` builds every link (the Studio's `hallUrl` and `floorPlanUrl` in `src/lib/decision-studio/urls.ts` too).
- **Reads** go through one `FloorSource` per game (`data/floorSource.ts`) over the `/floor/**` routes above; the
  prototype's fixtures serve tests and development only (decision 6), labelled on the plate.
- **Layers**: the plan (`plan/`: groups, rooms with one honest summary each, three zoom levels, the Hall cell), a room
  (`rooms/`: coverage strip over a paged, virtualised table; Quests carries its merged guest, the dialogue lines), a
  record (`l2/`: the Proof Sheet, quest map, map pages, economy and achievement pages, media players fed by the
  record's ingest `mediaFacts`), the lore room's Stripboard (`lore/`, from `setLore`), and **the Hall** (`hall/`,
  "Match Cut"): every decision, Studio round, casting and operation waiting for the owner, answered in place.
- **Writes** only through the Hall's existing doors (`src/lib/floor/hallWrites.ts`), each with a fresh page token
  under `x-poof-gate`: `status/actions` (answer, decide-for-me, move, a problem choice), `studio/submit` (pick,
  override, verdicts, a new round) and `studio/handoff` (the move from onboarding to production).
- **Keys** through one scoped registry (`keys/`), **state words and glyphs** through `src/lib/floor/states.ts`,
  **themes** as data (universal light or the game's `pof.theme.json`; Studio dark never applies, decision 4).
- **Not yet on the new page**: the owner's thoughts composer and review (approve, send back, resume, cancel) that the
  old Floor Plan drew; the Hall lists thought-linked work as operations, and `/api/games/<id>/thoughts/**` and the
  dispatch runner are unchanged. The design of that surface is open.
