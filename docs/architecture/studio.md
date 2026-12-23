# The game Studio

Spark game-cockpit Phase B (2026-12-13). The Studio view of a game (gtai today) is a design room: named **threads**
on the left, a **board** of live PoF views in the centre, the conversation on the right. Each thread is a Claude Code
session resumed turn after turn in its own worktree of the game repo (`studio/<slug>`), with pof-mcp attached; the
session composes the board, asks the owner A/B/C questions on the decisions board, and hands finished work to the
Night room as a lane on the PoF-owned `studio` page.

Registry standards it follows: `model-composed-workspace` / composition-region (fixed chrome, one region, spans on a
declared grid, low density, views own their numbers, figure-free model titles fall back to the host's view name,
bindings only to identities) and `reversible-screen-ops` (closed verbs, one validation door, an op cap per reply,
record-precedes-effect undo owned by the host, Stop restores the pre-turn arrangement, the user's hand wins).

## Contract and owners

| File | What it holds | Writer |
|------|---------------|--------|
| `src/lib/studio/studioTypes.ts` | the wire contract (client-safe): views, params per view, spans, limits, card/op/thread/event types, request bodies, `studioUrls`, `studioAskLane`, `STUDIO_NIGHT_ID` | Director |
| `src/lib/studio/studioDb.ts` | tables `studio_threads`, `studio_messages`, `studio_cards`, `studio_ops` on the shared `getDb()` | - |
| `src/lib/studio/studioEvents.ts` | the per-thread SSE registry (monotonic `seq`, bounded replay) | threadRunner, boardStore |
| `src/lib/studio/threadStore.ts` / `threadRunner.ts` | threads, transcript, turns | WP-B1b |
| `src/lib/studio/boardDoor.ts` | the ONE validation door (pure) | WP-B1a |
| `src/lib/studio/boardStore.ts` | board reads, `applyShow`, owner controls, `restoreBeforeTurn` | WP-B1a |
| `src/lib/studio/studioAsks.ts` / `studioReady.ts` | asks on the decisions board / the ready lane on the Studio page | WP-B1a |
| `src/lib/studio/board/*` | real door bindings, the worktree path door, file/diff reads, the decisions-answer hook, the routes' shared front | WP-B1a |

`GameDef.studio` (`src/lib/games/types.ts`) declares a game's Studio: `worktrees`, `base`, `pageRoot`, `prepFrom`,
`prep`, all relative to the PoF repo root. A game without it has no Studio and every Studio route answers 404 with
that reason.

## The board

A board is at most `STUDIO_MAX_CARDS` (8) live cards on a 12-column grid; a card's `span` is 4, 6, 8 or 12 (default 12
for `night-page`, `story-map`, `diff`, else 6). Cards are listed in reading `order` (0-based, always dense). Each card
is an existing PoF view that fetches its own data from its `params`, which carry identities and filters only, never
figures. A card's `title` is the model's (figure-free) or the host's `STUDIO_VIEW_LABEL[view]`.

### The door (`boardDoor.ts`)

`validateShow(req, ctx)` is pure: the world comes in through `DoorBindings` (one resolver per identity kind), so each
rule is tested without a disk. Rules in order; the first that fails names the refusal (`StudioRefusal`):

1. the thread exists (`unknown-thread`) and is not `closed` or `breached` (`closed`). A thread other than `inbox` takes
   assistant ops only while a turn runs (`thread-not-running`), so a late tool call after Stop cannot move the board
   Stop just restored. `inbox` (external sessions that name no thread) has no turn and is exempt.
2. `focus: { cardId, kind: 'focus' | 'highlight' }` must name a live card (`stale-target`); then only the op cap applies.
3. the view is in `STUDIO_VIEWS` (`unknown-view`).
4. params are checked per view (`VIEW_PARAMS`, the data form of `StudioViewParams`): unknown keys are dropped, a missing
   key, a wrong type or an identity outside its alphabet is `bad-params`.
5. `span` (`bad-span`).
6. title and caption. A title holding a digit, or longer than `STUDIO_TITLE_MAX`, is REPLACED by the host label and the
   op still applies, with the note in its op line. A caption holding a digit is REFUSED (`figure-in-caption`); a caption
   over `STUDIO_CAPTION_MAX` is `bad-params`. Why the split: a title always has an honest fallback, while a caption is
   optional prose the model chose to add, and dropping it silently would hide the refusal from the model.
7. bindings (`unknown-binding`): `ask.askId` is an ask on the decisions board in THIS thread's lane; `art-round.round`
   exists with images; `night-page.night` (and `lane`) exists in `listNights` (incl. `studio`); `entity-step` names a
   registered catalog, a seeded entity and a step label of that pipeline; `voice-cast.character` is known to the voice
   room; `doc`/`code` paths are existing files inside the thread's worktree, a `diff` path is inside it and its `base` a
   real commit; `sim-chart` names a known preset (combat: `SCENARIO_PRESETS` ids; economy: `default` only, since PoF
   registers no named economy presets); `navigate.href` is a relative lab address (`/?...` or `/layout?...`).
8. a new card fits: live cards < `STUDIO_MAX_CARDS` (`board-full`).
9. assistant ops in the current turn < `STUDIO_MAX_OPS_PER_TURN` (6) (`op-cap`), counted while a turn runs; an op spent
   stays spent when undone.

### Ops, undo and Stop (`boardStore.ts`)

Every applied change is one op (`studio_ops`) with a plain-words line the HOST builds from the view and params
("Showing the art round targets-2026-11-04."), never the model's text. Record precedes effect: the op row (with
`before_json`, the card's full prior state or null for a new card) and the effect run in ONE transaction, so an effect
that throws leaves no op behind. The effects sit on an exported `effects` object, which the tests make fail.

- `show` appends a card; `focus` moves a card to order 0 without changing the others' relative order; `highlight`
  toggles the marker only; `ask` is a show placed by the asks route; `ready` names no card.
- Undo (`applyOwnerControl({ action: 'undo' })`, a host action, never reachable from a tool): the newest not-undone op
  that touched a card is reverted from `before_json` (a card it created goes) and marked undone. Undo keeps the card's
  current pin. A `ready` op is not undoable (its lane stays on the Studio page).
- `remove-card` is an owner op (`kind: 'remove'`, undoable). `pin` / `unpin` set the card's marker directly and are not
  ops: `StudioOpKind` has no pin, and undo must not take the owner's pin away.
- Stop (`restoreBeforeTurn(threadId, turn)`): the assistant's ops of that turn are reverted newest first; an op whose
  card the owner changed later in the turn is marked undone but not reverted (the owner's hand wins).
- Every applied op publishes a `board` event (the whole `StudioBoard`), every refusal a `refused` event with the turn.

## Routes

All under `/api/studio/[gameId]/threads/[slug]`, envelope via `apiSuccess` / `apiError`. Unknown game 404, a game
without `studio` 404 with the reason, a slug outside `STUDIO_SLUG` 400, an unknown thread 404 (except `inbox` on a write,
created on first use). POSTs sit behind `requireOperator`; pof-mcp calls them with the operator token.

| Route | Does |
|-------|------|
| `GET .../board` | the `StudioBoard` (live cards in order, newest 30 ops). |
| `POST .../cards` | `StudioShowRequest` through the door. 200 `{ op, card }`; a refusal is 409 with `error: '<refusal>: <reason>'` and `details: { refusal, reason }`. |
| `POST .../asks` | `StudioAskRequest`: files the ask, places the `ask` card. 200 `{ askId, op, card }`; a door refusal before anything is written 409. |
| `POST .../ready` | `StudioReadyRequest`: files the thread's lane on the Studio page. 200 `{ lane, op }`. |
| `GET .../file?path=` | `{ path, text, truncated }` for a worktree text file (400 KB cap, binary refused 415). |
| `GET .../file?diff=1[&base=][&path=]` | `git diff <base>...HEAD [-- path]` (base defaults to `game.studio.base`, so the diff is against the merge-base), execFile, 10 s. |

Every path a session names goes through the worktree path door (`board/worktreePath.ts`): relative only, no `..`, not
in `.git`, and the real path (symlinks followed) re-checked inside the worktree's real path.

## Asks continue the thread

`POST .../asks` writes `<decisions root>/asks/studio-<slug>-<n>.json` in the lanes' own shape (`decisionTypes.ts`:
`{ id, lane: 'studio-<slug>', question, options: [{ key, label, tradeoff, frames }], default?, asked }`, 2-4 options,
unique keys, option media resolved from the worktree to absolute `frames`), `n` the next free number, atomic and
serialised. The door runs as a dry run FIRST, so a full board or a spent op cap refuses before a question lands on the
owner's board. The Decisions room shows the ask like any lane's.

The owner answers behind the human gate (`POST /api/games/[gameId]/decisions`). After a successful `writeAnswer`, an ask
whose lane starts with `studio-` calls `startTurn(gameId, slug, text, { kind: 'answer', askId, choice, note })`
(`board/answerHook.ts`); the text names the question, the chosen option's label and the note. The outcome is in the
response as `continued: { ok: true, turn } | { ok: true, queued } | { ok: false, reason }`; other lanes' answers carry
no `continued`. `queued` means the thread's turn was still running: the answer waits (in memory) and starts the next turn
when that one settles, a changed answer replaces the waiting one, and several go one turn at a time. A waiting answer and
one that could not be sent each leave a system line in the thread.

## Ready for review: the `studio` night

`POST .../ready` merges the thread's lane into `<pageRoot>/page-draft/lanes.json` (`gtai.night-page/1`, night `studio`,
title "Studio: ready for review" on first write): lane id = slug, name = thread title, `commits` =
`git rev-list --count <base>..studio/<slug>` in the worktree, `calls` as `[question, recommendation]`, media copied to
`page-draft/v/<slug>-<i>.<ext>` and listed `{ id, type, src, caption }` as `page.mjs` writes them. A re-ready replaces
that lane (and its `v/` copies); other lanes and unknown keys stay; `verdicts.json` is never touched. A lanes.json that
exists but cannot be read is refused 409, never overwritten. The `ready` op line goes on the board.

The nights readers accept the id `studio` (`isNightId`, `nightRootFor`, `studioNightRoot` in `nightsConfig.ts`): it
resolves to `GameDef.studio.pageRoot` (env override `POF_GAME_STUDIO_PAGE_<ID>`), page folder `page-draft`.
`listNights` lists it FIRST once its lanes.json exists (also when the numbered nights are not configured); page reads,
media and verdict writes work as for any night. "Where it stands" skips it when picking the last night.

## Threads and the turn runner (WP-B1b)

### Threads (`src/lib/studio/threadStore.ts`)
- One row per `(game_id, slug)` in `studio_threads`; the transcript is append-only in `studio_messages`. Every write
  publishes its event (`thread` for a state change, `message` for a transcript line) on the thread's channel.
- **Create** (`createThread`): the slug must match `STUDIO_SLUG`, `inbox` is reserved, the title is 1-80 chars, and the
  slug is unique per game. The row is inserted `preparing` and the worktree is made in the background, after which
  the row is `idle` (with a "Workspace ready on studio/<slug>" system line plus any prep warnings) or `failed` with a
  reason. Creating a `failed` slug again retries on the same row.
- **Inbox** (`ensureInboxThread`): created on first use (the threads GET creates it). It has no worktree and no branch
  (`branch: ''`), and it can be neither run nor closed.
- **Interrupted** is derived at read time (`toThreadView`). A row stored `running` reads `interrupted` when no turn is
  live in this process and cli-service does not know its `executionId`, which is what happens after a server restart.
  An interrupted thread can start a new turn.
- **A preparation cut short** is derived the same way. A row stored `preparing` with no preparation in this process
  (a restart in the middle of a checkout) reads `failed`. Creating the slug again, or closing the thread, first clears
  the half-made worktree and its branch (`clearHalfMade`), and refuses when that branch holds a commit.
- **openAsks** counts the unanswered asks on the decisions lane `studio-<slug>` (from the asks and answers files).
- **Close** (`closeThread`) is refused while a turn runs, while the thread is preparing, and for the inbox. It is also
  refused when the worktree holds uncommitted work, because that work would be lost; the refusal says so. Otherwise
  `git worktree remove --force` runs (the flag is needed for submodules and for ignored prep files), the branch is
  kept, and the thread moves to `closed`.
- The process-local registry on `globalThis` (`markTurnLive`, `isTurnLive`, `threadBusy`) holds the per-thread lock.
  A hot reload keeps it and a restart loses it, the same lifetime as cli-service's executions.

### Worktrees (`src/lib/studio/worktree.ts`)
- `studioPathsFor(gameId)` resolves `GameDef.studio` against the PoF repo root (`POF_GAMES_ROOT`, else cwd). The game
  repo is `gameRootFor` (`POF_GAME_ROOT_<ID>`, else `engine.root`).
- `prepareWorktree` runs `git -C <engine.root> worktree add <worktrees>/studio-<slug> -b studio/<slug> <base>`, then
  `git submodule update --init` (skipped when there is no `.gitmodules`). It then copies each `prep` path (files and
  folders) from `prepFrom`. A missing source becomes a named warning rather than a failure, and a prep path that
  contains `..` is refused as a warning. If anything fails after the add, the half-made worktree and its new branch
  are removed. A branch `studio/<slug>` that is already there (a closed thread keeps its work on it) is refused before
  the add, by name, and never deleted.
- Every git call goes through `src/lib/dispatch/git.ts`: `execFile` with no shell, a 60 s timeout (10 min for the submodule init) and
  `GIT_TERMINAL_PROMPT=0`. Each failure returns git's own stderr as the reason.

### The runner (`src/lib/studio/threadRunner.ts`)
- `startTurn` runs synchronously. It refuses a thread that is not idle or interrupted, has no workspace (the inbox
  gets "the inbox has no workspace; start a thread"), is busy closing, has an empty or oversized message, or belongs
  to a game already running `STUDIO_MAX_RUNNING` turns (a third is refused, not queued). It then **takes the lock
  before any await**: state `running`, `turn + 1`, and the owner's message appended.
- The background part of the turn:
  1. Snapshot the fence.
  2. Build the prompt (below).
  3. Call `startExecution(worktree, prompt, claudeSessionId, …, { mcpConfigPath, logDir, …resolveDispatchModelChoice({ taskType: 'studio-turn' }), attribution: { taskType: 'studio-turn', taskLabel: title, sessionKey: '<game>/<slug>' } })`.
- Stream mapping:
  - Assistant text becomes `delta`, whose `text` is the turn's running text so far. Clients **replace** it, they do
    not append.
  - `tool_use` and `tool_result` become `tool` events with status started or done. A call still open when the turn
    ends gets status error.
  - The session id is stored on `init` and on `result`, so a turn that is stopped part-way still resumes the same
    session next time.
- The turn settles once, on whichever comes first: the result, an error, or a clean process exit with neither. On
  settling, the assistant message is persisted and the fence is checked. The thread then moves to `breached`, with a
  system line naming each change, or back to `idle`. The lock is held until this is done.
- **Stop** (`control: stop`) does the following in order:
  1. `abortExecution`.
  2. `restoreBeforeTurn(threadId, turn)`.
  3. Appends a system line: "Stopped. Nothing changed." or "Stopped. Rolled back N board changes."
  4. Keeps the partial reply.
  5. Runs the same fence check.

  Because the abort's own exit event arrives after the stop, it is ignored. **Clear breach** is owner-only and
  returns the thread to `idle`.

### Prompts (`src/lib/studio/studioBrief.ts`)
- **First turn:** the Studio brief, then the owner's text. The brief is generated from `studioTypes.ts`: every
  `STUDIO_VIEWS` entry with its host label and params, the limits, and the `StudioRefusal` codes. It also states the
  fence rules (work only in this worktree on `studio/<slug>`, commit there, never touch main, the PoF repo or other
  folders) and the tools (`pof_studio_show`, `_board`, `_ask`, `_ready`, `pof_game_where`, each with `game` and
  `thread` set). `VIEW_PARAMS_DOC` and `REFUSAL_DOC` are typed against the contract, so a view, param or refusal added
  without its line fails the typecheck.
- **Later turns** (`--resume`): only the owner's text plus `Board: <card id> <view>, …`. An answer turn begins with
  "The owner answered your ask <id>: option <key>."

### The fence (`src/lib/studio/fence.ts`)
- Before the turn the runner records the game repo's main checkout and the PoF repo: `rev-parse HEAD` and
  `status --porcelain --untracked-files=all`. After the turn it compares both **against that snapshot**, never against
  a clean tree (PoF carries other work), and checks that the worktree is still on `studio/<slug>`.
- Each difference becomes one breach line, naming up to 8 paths per tree.
- Honest limits:
  - The check detects a breach after the turn; it does not prevent one.
  - A change another process makes to either tree during the turn also reads as a breach, so the owner judges it and
    clears it.
  - Refs other than the main checkout's HEAD are not compared: night lanes may share the repo's refs.

### MCP config and logs (`src/lib/dispatch/pofMcpConfig.ts`, cli-service)
- `<studioDir>/mcp.json` holds ONLY the `pof-mcp` entry from the PoF repo's `.mcp.json`. Its `POF_APP_ORIGIN` is the
  request's origin (`getOriginFromRequest`), and `POF_OPERATOR_TOKEN` is passed through when it is set (the file is
  written mode 0600). The file is rewritten only when its content would change.
- The threads POST and the messages POST write it. A turn started by the decisions-answer hook uses the existing file;
  if none exists, one is written for `getAppOrigin()`.
- `studioDir` is `POF_STUDIO_DIR`, else `<dirname(resolveDbPath)>/studio` (`~/.pof/studio`). Logs go to
  `<studioDir>/logs`.
- New cli-service options (additive; the defaults are byte-identical, which the `buildCliArgs` tests prove):
  - `mcpConfigPath` appends `--mcp-config <p> --strict-mcp-config` and wins over `enableMcp`.
  - `logDir` sends the terminal log there. A missing cwd then raises an ERROR event and is never created.
- On Windows (`shell: true`), args are now checked by `quoteArgsForCmd`. Plain args pass unchanged. An arg with a
  space or `; , = ( )` is double-quoted (trailing backslashes doubled). An arg with a character cmd.exe acts on even
  inside quotes (`" % ! ^ & | < >` or a newline) is refused as an ERROR event before spawn.

### Routes (`src/app/api/studio/[gameId]/threads/…`)
| Route | Body | Guard | Answers |
| --- | --- | --- | --- |
| `GET threads` | - | - | `{ threads }` (the inbox included) |
| `POST threads` | `StudioCreateThread` | `requireOperator` | 202 `{ thread }` (`preparing`); 400 bad slug or title; 409 duplicate or unbound game root |
| `GET threads/[slug]` | `?limit=` | - | `{ thread, messages, board }` |
| `POST …/messages` | `StudioSendMessage` (≤ `STUDIO_MESSAGE_MAX`) | `requireOperator` + human gate | 202 `{ turn }`; 409 with the refusal |
| `POST …/control` | `StudioControl` | `requireOperator` + human gate | `stop`, `clear-breach` and `close` go to the runner or store; `undo`, `remove-card`, `pin` and `unpin` go to `applyOwnerControl` (409 + `details.refusal`) |
| `GET …/stream?after=` | - | - | SSE: replay plus follow, an `id: <seq>` line per event, `Last-Event-ID` honoured, a heartbeat every `UI_TIMEOUTS.sseKeepalive`, `X-Accel-Buffering: no`, and cancel unsubscribes |

- A game without `studio` answers 404 with the reason.
- The human gate is `gateRefusal` (the Voice/Decisions page token). A request without browser fetch metadata, such as
  the CLI or the session's own tools, is refused with 403.

## The session's tools (pof-mcp `studio` group)

A thread's Claude session reaches the board only through five pof-mcp tools (`tools/pof-mcp/src/tools/studio.ts`),
each a thin HTTP call to a PoF route; the validation door is the app's, never the tool's.

| Tool | Route | Annotation |
|---|---|---|
| `pof_studio_show {game, thread?, view, params, title?, caption?, span?, focus?}` | `POST studioUrls.cards` (`StudioShowRequest`) | write |
| `pof_studio_ask {game, thread?, question, options (2-4), default?}` | `POST studioUrls.asks` (`StudioAskRequest`) | write |
| `pof_studio_ready {game, thread?, verdict, got, weak, calls, media?}` | `POST studioUrls.ready` (`StudioReadyRequest`) | write, destructive (a repeat replaces the thread's review card) |
| `pof_studio_board {game, thread?}` | `GET studioUrls.board` | read-only |
| `pof_game_where {game}` | `GET /api/games/[gameId]/where` | read-only |

- **Inbox default.** `thread` omitted means the `inbox` thread (`INBOX_SLUG`): an external session (a terminal, a
  night lane) that names no thread lands there.
- **No thread identity from the environment.** One pof-mcp config serves every thread, so nothing in the process
  says which thread is calling: the first-turn brief names the game and thread, and the session passes `thread` on
  every call.
- **Path-safe ids, everything else at the door.** The tools refuse a game id or thread slug that could bend the URL
  (`..`, `/`, uppercase; the slug rule mirrors `STUDIO_SLUG`) before any request. View params, spans, figure-free
  titles, bindings and the card/op caps are judged only by the board door. A refusal reaches the session as
  `isError` with the app's code and reason verbatim (`Refused (<code>): <reason>` when the route answers an
  `ok: false` op result, the route's own error message otherwise).
- **One authority.** pof-mcp cannot import app code, so `studio.ts` mirrors `STUDIO_VIEWS`, `STUDIO_SPANS`,
  `STUDIO_SLUG`, `INBOX_SLUG` and the `studioUrls` paths; `studio-tools.test.ts` reads `studioTypes.ts` as text and
  fails when a mirror drifts.
- **Asks do not block.** `pof_studio_ask` returns at once with a note: the owner's answer arrives as the thread's
  next turn, so the session ends its turn rather than waiting or polling.

## The Studio screen (WP-B3)

`src/components/layout-lab/StudioView.tsx` (mounted by `LayoutLab` as `<StudioView t={theme} gameId={gameId} />`)
plus `src/components/layout-lab/studio/`.

### Surfaces

| Region | File | What it does |
|---|---|---|
| Shell | `StudioView.tsx` | Three columns: threads (240 px) · board (flexible) · conversation (380 px). Below 1200 px the conversation is a non-modal drawer over the board's right edge (toggle "Conversation"); below 720 px the threads sit above the board. A game without `studio` renders an EmptyState ("Studio needs a game repo") with no controls and no fetch. |
| Threads | `studio/studioThreads.tsx` | `GET studioUrls.threads`; one row per thread: title, state as StatusDot glyph + word (`THREAD_STATE`), StatusTag "waiting on you" while `openAsks > 0`. "New thread": title -> derived slug (`slugFromTitle`, editable, checked against `STUDIO_SLUG` and the existing slugs), gated `POST`. The selected thread's live `thread` event overrides its row. |
| Conversation | `studio/studioChat.tsx`, `studio/studioTranscript.tsx` | State notice, transcript (owner / assistant via `MarkdownProse` / system lines drawn as dashed notes with a glyph), refused ops as notes, the live bubble (streamed text + one chip per tool call), composer (Enter sends, Shift+Enter newline) or Stop while running. Close thread sits behind the "…" menu with `ConfirmDialog` (disabled while running). |
| Board | `studio/studioBoard.tsx`, `studio/studioCard.tsx` | Ops strip (newest 3 lines; Undo only on the newest not-undone op), then a 12-column grid: cards sorted by `order`, `gridColumn: span <span>` (every card spans 12 when the viewport is under 900 px). Card chrome: title, the host view label beside a model title, caption, Pin/Unpin, Remove (undoable), and a highlight marker (accent edge + "highlighted" word — the card never moves). Each body sits in `StudioCardBoundary`: a throw draws a contained red note with "Try again"; the rest of the board stays. |
| Live | `studio/useStudioSession.ts`, `studio/studioSession.ts` | One REST read (`GET thread` -> `{ thread, messages, board }`) folded with one EventSource per selected thread, inside `useSuspendableEffect` (hidden lab closes it; return reopens with `after=<lastSeq>`; an error reopens after `UI_TIMEOUTS.streamReconnectDelay` and re-reads REST). A heartbeat whose seq is below the cursor means the server restarted: the cursor drops to it and REST is re-read. Pure reducer `applyStudioEvent`: seq dedupe, `thread`/`board` snapshots, `message` upsert by id, `delta` (cumulative or chunked) + `tool` into the newest turn's live bubble, `refused` notes (newest 6). |

### States

- `preparing` -> LoadingRow "Preparing the workspace…"; composer disabled.
- `failed` -> red notice with `reason`.
- `breached` -> red notice with `reason` and "Clear and continue" (control `clear-breach`); states that the fence check runs after the turn.
- `interrupted` -> amber notice: the server lost this turn; send a message to continue (composer enabled).
- `running` -> live bubble + tool chips; Stop (control `stop`) replaces the composer; "reconnecting to the live stream…" while the source is down.
- `closed` -> read-only notice naming the kept branch; no composer, no "…" menu; card controls off.
- No gate token -> every owner act (send, Stop, Undo, pin, remove, clear, close, create) is disabled and says "Getting the owner token…" or the refusal.

### Card registry (`studio/cards/registry.tsx`, typed `{ [V in StudioView]: CardRenderer<V> }`)

| View | Renders |
|---|---|
| `ask` | the Decisions room's `DecisionCard` for `askId` (gated answer POST to `/api/games/<id>/decisions`); "not on the decisions board" when absent |
| `art-round` | `ArtRoom` with `initialRound` |
| `night-page` | `NightRoom` with `initialNight` / `initialLane` (passed to `NightPageView.initialLane`) |
| `lanes` | `Lanes` (`game/operations/lanes.tsx`, local evidence-lane state) |
| `build-health` | `BuildHealth` (`game/operations/buildHealth.tsx`, `lane` param, no clear button) |
| `decisions` | `DecisionsRoom` |
| `where` | `CockpitWhere` over `useApiRead(cockpitUrls.where)`; a figure opens its Cockpit room (a click) |
| `entity-step` | read-only `ViewPanel` over the stored artifact (`getCatalogPipeline` + `useCachedArtifacts`); "Open in Production" button |
| `story-map` | `GtaiCampaignMap` in a 480 px box (GTAI only; other games get one line) |
| `combat-lab` | `CombatLabRoom` |
| `voice-cast` | LINK card into the Voice room's casting page (GTAI only). Not mounted: `CastingRoster` writes `?room=voice&cast=` on every pick and needs the Voice room's own gate token |
| `doc` | `MarkdownProse` over `GET file?path=` |
| `code` | `CodeViewer` over `GET file?path=` (language by extension, `focusLine`) |
| `diff` | plain unified-diff block over `GET file?diff=1[&path=][&base=]` (not `PromptDiffView`, which diffs two texts itself) |
| `sim-chart` | honest "not wired yet" card: neither simulator route addresses a preset by name |
| `navigate` | link card; only same-origin lab addresses (`isLabHref`) are offered |

Lab moves from a card (`studio/labNav.ts`) push a history entry and fire `popstate` — the lab's own address sync
and the Cockpit `room` param pick them up; Back returns to the Studio. Nothing navigates on its own.

### Selectors (for the visual check)

`studio-view` (`data-layout` = `wide` | `drawer` | `stacked` | `not-configured`) · `studio-threads` ·
`studio-thread` (`data-slug`, `data-state`, `aria-current`) · `studio-thread-state` · `studio-new-thread` ·
`studio-new-thread-form` · `studio-new-title` · `studio-new-slug` · `studio-new-create` · `studio-new-problem` ·
`studio-chat` · `studio-chat-toggle` · `studio-chat-drawer` · `studio-thread-menu` · `studio-close-thread` ·
`studio-transcript` · `studio-msg-owner` / `studio-msg-assistant` / `studio-msg-system` · `studio-refused` ·
`studio-live` · `studio-tool` (`data-status`) · `studio-composer` · `studio-send` · `studio-stop` ·
`studio-chat-error` · `studio-failed` · `studio-breached` · `studio-clear-breach` · `studio-interrupted` ·
`studio-closed` · `studio-board` · `studio-ops` · `studio-op` (`data-op`, `data-undone`) · `studio-undo` ·
`studio-board-error` · `studio-board-empty` · `studio-grid` · `studio-card` (`data-card`, `data-view`,
`data-span`, `data-highlighted`, `data-pinned`) · `studio-card-caption` · `studio-card-pin` · `studio-card-remove` ·
`studio-card-crash` · `studio-read-error` · card bodies: `studio-entity-step`, `studio-entity-step-open`,
`studio-diff`, `studio-story-map`, `studio-navigate-open`, `studio-voice-cast-open`, `studio-sim-unwired`,
`studio-ask-missing`.

### Read leniently (contract left these open)

- `GET threads` -> `{ threads }` (a bare array is read too); `GET threads/<slug>` -> `{ thread, messages, board }`;
  `GET file` -> `{ path, text, truncated }` (a bare string, `content` or `diff` are read too); a truncated file says so
  under its card (`studio-file-truncated`).
- Stream frames: plain `data:` lines; named `event:` frames are also accepted.

## Known gaps

- (Closed f3cc6cf82) The model removes a card with `focus: { cardId, kind: 'remove' }`; a card the owner pinned is
  refused (`stale-target`), and the removal is an undoable op like any other.
- `studio-turn` is deliberately unmapped in `model-policy.ts` (like `interactive`): a Studio turn runs on the session's
  default model.
- `sim-chart` renders an honest "not wired yet" card: neither simulator runs a preset by name yet.
- The fence check runs after a turn, so a breach is detected, not prevented; another process changing the PoF tree or
  the gtai main checkout mid-turn reads as a breach the owner clears (the message names the paths).
- Economy `sim-chart` presets: PoF has no named economy preset registry; only `default` binds.
