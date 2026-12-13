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
response as `continued: { ok: true, turn } | { ok: false, reason }`, never swallowed; other lanes' answers carry no
`continued`.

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

<!-- threads: B1b -->

<!-- mcp: B2 -->

<!-- ui: B3 -->

## Known gaps

- The model has no `remove` verb: `StudioShowRequest.focus.kind` is `'focus' | 'highlight'` only, so on a full board
  the model can only ask; the owner removes a card. Counter-proposal: add `'remove'` to that union (pinned cards
  refused), as a door rule before the op cap.
- Economy `sim-chart` presets: PoF has no named economy preset registry; only `default` binds.
