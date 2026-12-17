# Project status (the Floor Plan data plane)

WP1 of the Floor Plan (2026-12-17). A game's **project status** is its design decisions, its open problems, the
evidence behind them, its imported assets and an append-only history, all in PoF's SQLite. The owner's LLM agent
onboards a game into it and keeps it current; the Floor Plan page (WP3) shows it; the owner's clicks on that page land
at once AND wait in an **inbox** the agent reads on the owner's next chat message (WP2: the MCP tools and the hook).

This doc covers the data plane only: the wire contract, the store, the rules the snapshot computes, and the routes.

## Contract and owners

| File | What it holds |
|------|---------------|
| `standard/packages/contracts/src/dimensions.ts` | `pof.dimensions/1`: the 10 areas and 67 decisions (`DEFAULT_DIMENSIONS`), `parseDimensions`, `extendDimensions` (a genre pack adds decisions; a duplicate id is refused), `orderedDimensions`, `DECISION_STATE_LABELS` |
| `standard/packages/contracts/src/status.ts` | `pof.status-snapshot/3` (`StatusSnapshotSchema`, `parseStatusSnapshot`), the inbox item (`InboxItemSchema`, `parseInboxItem`), every wire enum, `PROBLEM_IMPACT`, `STATUS_RANKING_RULE`, `readinessPct` |
| `src/lib/game-status/statusDb.ts` | the `gs_*` tables on the shared `getDb()` (`getStatusDb`, `ensureStatusTables`) |
| `src/lib/game-status/writes.ts` | every write: validated, one transaction each, a history line each |
| `src/lib/game-status/snapshot.ts` | `buildSnapshot(gameId, now)` |
| `src/lib/game-status/events.ts` | the per-game `status.changed` SSE registry |
| `src/lib/game-status/gate.ts` | the owner-action gate (`x-poof-gate`) over `@/lib/voice/gate` |

Both contract modules are exported from `@pof-std/contracts` and browser-safe.

## Data model

| Table | Key | Holds |
|-------|-----|-------|
| `gs_meta` | `game_id` | pitch, genre, engine, phase, launch_at, onboarded_at, updated_at. **A game has a status once this row exists**; any write creates it. |
| `gs_decisions` | `game_id, dimension` | state, answer, proposal, reason, source, decided_by, decided_at. A decision with no row is `open`. |
| `gs_problems` | `game_id, id` | kind, dimension, severity, title, detail, cause, owner, action_json (`ProblemAction`), opened_at, status, fixed_at |
| `gs_evidence` | (rows) | dimension, name, run_ref, checked, passed, at |
| `gs_assets` | `game_id, id` | name, category, stage, licence, source, tool, model, path |
| `gs_history` | autoincrement id | at, who, kind, dimension, from_val, to_val, what. **Append-only**: no code updates or deletes it, and two triggers make the database refuse it. |
| `gs_inbox` | `id` (uuid) | game_id, created_at, kind, dimension, problem_id, payload_json, state, expires_at, settled_at, settled_note |

All times are ISO-8601 UTC instants; the UI computes ages. Absent values are omitted keys in every wire shape.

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

## The writes

The agent's door is `POST .../status/write` `{ op, ...input }`; every op appends history and publishes `status.changed`
after the commit. A refusal is a `WriteResult` error with a status (400 malformed, 404 missing, 409 conflicts with the
stored state, 500 the store failed) and changes nothing. A dimension outside `DEFAULT_DIMENSIONS` is refused.

| `op` | Input | Effect |
|------|-------|--------|
| `writeDecision` | `{ dimension, action, value?, proposal?, reason?, source?, by?, evidence? }` | `action`: `ask` (one decision is asked at a time; the previous one returns to `proposed`/`open`), `propose`, `confirm` (value or the proposal), `change`, `lock`, `na` (reason), `evidence` (`{ name, passed, runRef?, checked? }`; only a settled decision; pass -> `evidenced`, fail -> `confirmed`, a lock stays locked), `block` (reason), `reopen`. `source` is kept when omitted. A `locked` decision refuses every action but `evidence` (409). |
| `openProblem` | `{ id?, kind, dimension, severity, title, detail?, cause?, owner?, action?, by? }` | a new open problem (`id` defaults to `p-<8 hex>`; an existing id is 409) |
| `fixProblem` | `{ id, note?, by? }` | open -> fixed |
| `addEvidence` | `{ dimension, name, passed, runRef?, checked?, by? }` | records a check result without moving the decision |
| `importAssets` | `{ assets: [{ id, name, category?, stage?, licence?, source?, tool?, model?, path? }], by? }` | upsert by id; a re-import of the same records writes nothing (idempotent) |
| `setMeta` | `{ pitch?, genre?, engine?, phase?, launchAt?, by? }` | sets the given fields; the first write onboards the game |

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

Deferred from the tested snapshot (v1 does not store them): team, milestones, palette, per-decision contents, activity,
viewer, the scenario's tags/perspective/complexity/mentality/stores, the day counters, a blocker's root dimension.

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

All answer the `apiSuccess` / `apiError` envelope.

**Gate limit:** the page token is the Voice room's token (`@/lib/voice/gate` mints one shape for both), so a token
minted for either page passes the other's gate. Both are owner pages behind the same browser-fetch check; the gate stops
the CLI and the agent's tools, not a local process that forges browser headers.

## Tests

`src/__tests__/lib/game-status/` (writes: the one-transaction click with a forced failure, superseding, ack twice,
expiry as a write, append-only history, validation; snapshot: two hand-built readiness/ranking cases; routes: envelope
smoke tests) and `standard/packages/contracts/test/{dimensions,status}.test.ts`.

## Agent side (WP2)

The owner's own Claude Code session reaches the data plane through pof-mcp's `status` group
(`tools/pof-mcp/src/tools/status.ts`). Every tool is a thin call to one route above; pof-mcp imports no app code.
It mirrors `STATUS_WRITE_OPS`, `DECISION_ACTIONS` and `GAME_ID_PATTERN`, and `tools/pof-mcp/src/status.test.ts`
fails when a mirror drifts from its source file.

| Tool | Route | What it adds |
|---|---|---|
| `poof_status_guide` | none | the onboarding and upkeep procedure, as instructions to the agent |
| `poof_game_register {root}` | `POST /api/games` | registers the folder holding `pof.game.json` |
| `poof_status_get {gameId, dimension?}` | `GET .../status` | a bounded summary: no decision map, no history, lists capped at 40 with the rest counted; `dimension` returns one decision in full |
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
