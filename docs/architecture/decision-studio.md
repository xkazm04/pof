# Decision Studio and the council

The Decision Studio (`/decide`) is where a game's owner settles design decisions by comparing
variants side by side (text, images, runnable spike pages), picking one, writing their own answer,
or asking for another round with a direction. Variants come from the owner's chat agent or from the
**council**: the same brief run on several model x effort seats. It is separate from the Floor Plan
on purpose (owner, 2026-12-18) until the two experiences are consolidated; a pick writes the
decision's answer through the Floor Plan's own owner door, so both always agree.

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

- One `exploring` exploration per (game, decision). An exploration has rounds; a round has 1-8
  variants labelled A, B, ...; a round may be blind (seat identity hidden until the pick).
- **Submit** (`POST /api/games/[gameId]/studio/submit`, human-gated with the `x-poof-gate` page
  token like the Floor Plan) carries verdicts (keep/drop) and notes plus ONE of: a pick, an
  override (written as an `owner` round and picked), or `more` (a direction; with a council preset
  it starts a blind council run whose outputs land as the next round, without one it queues a
  request for the chat agent).
- **A pick** marks the exploration picked, reveals its council runs, and calls `recordOwnerAction`
  (kind `answer`) in the same transaction: the decision's answer becomes the variant's summary plus
  "(picked in Decision Studio: <dimension> round <n> <label>)", with a history line and an inbox
  item for the agent.
- `GET /api/games/[gameId]/studio` lists explorations and pending requests, and lands finished
  studio-origin council runs as rounds (`syncRounds`).
- Agent side: pof-mcp `decide` group (`pof_decide_list`, `pof_decide_open`, `pof_decide_add_round`
  with `copyFrom`, `pof_decide_requests`, `pof_decide_request_done`); seed script
  `scripts/decision-studio/import-spike.mjs`.
- **Spikes are self-contained.** Files are served by `GET .../studio/file/<path>` with
  `Content-Security-Policy: sandbox allow-scripts` and `nosniff`, into `sandbox="allow-scripts"`
  frames (an opaque origin). Such a frame cannot fetch its own files without CORS, and the route
  sends none (it would let any sandboxed page on any site read the area), so a spike is one page
  with classic scripts and inlined assets.

## The council (`src/lib/council/`)

- A run = mode + brief + seats. Seats: `claude` (`--model`, `--effort`) and `codex` (`-m`,
  `-c model_reasoning_effort=`); presets in code (`fable-high-vs-astra-xhigh`, `opus-vs-sol`).
- Modes: `attempts` (every seat answers), `judge` (every seat scores the other seats' outputs, never
  its own model's), `synthesis` (the first seat fuses picked outputs). Kinds: `text` (no tools),
  `image` (codex image_gen), `spike` (a self-contained `index.html`, write access confined to the
  seat folder).
- Blind runs return no seats and no seat ids until `reveal`. At most 3 CLI children run at once
  across the machine (slot files in the temp folder); cancel kills each child by PID; a server
  restart marks orphaned runs failed. Every run spends the owner's subscriptions.
- `/api/council/presets`, `/api/council/runs` (POST start, GET list), `/api/council/runs/[runId]`
  (GET, DELETE cancel), `/api/council/runs/[runId]/reveal`; pof-mcp `council` group.

## The page (`src/app/decide`, `src/components/decide/`)

A standalone client page, not in the lab LRU, in the Floor Plan hall's style (the hall's tokens
mirrored as `--fp-*` on `.dc-root`), redesigned after the owner rejected v1 (2026-12-18). It shows
**one decision per screen** and fits the viewport with no page scroll from 1366x768 up. A slim top
bar holds the game, area > decision breadcrumb, state marks (glyph + word, the Floor Plan's
`MarkGlyph`), an "All decisions" popover and n-of-N stepping (Previous/Next, arrow keys). The
round's variants are the page: a gallery of large tiles (text, images, spike pages drawn at
560x720 and CSS-scaled to fit), each with Pick / Keep / Drop / note / Focus (fullscreen in the
shared modal), and a round switcher for older rounds. One dock row holds the next-round direction
(my agent or a council preset, kind), "my own answer" and ONE Submit that says what it will send.
Council progress is a strip of per-seat chips. The URL is the state (`g`, `d`); unseen rounds are
tracked per browser (localStorage `pof.decide.seen.<g>`).

### Question mode (2026-12-18)

The Studio is where a game's owner answers its design decisions, not the terminal. Text variants render
as option cards (an example image on top when the variant has an image file, the summary as the
title, the body, a Recommended badge when `recommended`); one click picks a card; keys 1-4 pick
A-D; Enter submits; after a submit or "Skip for now" the page confirms ("Saved: <decision> -> B")
and moves to the next exploring decision in area order. The top bar counts "Answered x of N" and
the jump menu counts per area. `StudioSubmit.note` travels with any submit: stored as
`Exploration.ownerNote` (latest wins, history in `studio_notes`), appended to the answer on a pick,
and added to the council prompt on "more". Agent side: `GET /api/games/[gameId]/studio/answers?since=`
(pof-mcp `pof_decide_answers`) returns every exploration changed since the cursor (pick, override,
notes, verdicts, pending requests); pass the returned `next` as the following `since`.

Option cards read their text through `src/components/decide/optionLines.ts` (pure, tested): body
lines become bullets with an in-favour / cost-or-risk / neutral marker chosen by a cue word (glyph +
word, colour only repeats it); the summary's lead-in (up to ':' or ' - ', else ';', else a late
comma on long summaries) is a bold kicker; options starting "Decide later" / "Later" or naming
"after the first playable" are drawn lighter; Recommended is a flag on the card edge, never a
pre-pick. Cards in a row share one height with fixed zones (image 16:9, headline, bullets, actions);
styles in `decide-option.css`.

The dock is note-only (owner, 2026-12-18): a note with no pick queues a `studio_requests` row whose
direction is the note, and the agent decides what it is (another round, the owner's own answer, or
a question back). The header's ⋯ menu hands the decision to Claude Desktop
(`claude://claude.ai/new?q=`) or the OpenAI desktop app (`codex://new?prompt=`, which this machine
registers; there is no `chatgpt://`) with a prompt built by `src/components/decide/handoff.ts`
(game, decision, options, picks and notes, settled decisions, what to do, the page link); the full
prompt is always copied, URLs stay under 2000 characters (Chromium's Windows limit for app links),
and a web fallback is offered (`claude.ai/new?q=`, `chatgpt.com/?q=`).

A round of 5 or more variants is a board (4/3/2/1 columns by width, image-first cards with a
two-line headline, the grid scrolls inside the gallery with "n more below"); keys 1-8 on a board;
Focus flips through a round with Previous/Next and the arrow keys; the gallery clips at its bottom
edge so cards never cover the dock.

Each explored decision has a status derived from data (`src/components/decide/decisionStatus.ts`):
waiting on you, new round, with your agent (a pending request), generating (a running council run),
answered, decide later. Stepping and auto-advance go only through "waiting on you" and "new round";
the top bar counts "n with your agent"; a slim stage banner names the status and shows the agent's
latest reply once; Submit warns when the agent already has a note; the Saved line says where the
submit went (Floor Plan answer vs note to the agent). `GET /studio` carries `recentRequests` (the
last 50 in any state, with `settledAt`).

## Decide -> Floor Plan (2026-12-19, spark decide-to-floor-plan)

- **Studio media** (`GET /api/games/[gameId]/studio/media`, read-only, not guarded;
  `src/lib/decision-studio/media.ts`, `pof.studio-media/1`): per dimension with an exploration, the
  NEWEST exploration that is not parked speaks: `picked` (the picked variant plus its round number)
  or `exploring` (`current`: the newest round's variants). Each `MediaItem` carries `thumb` (file URL
  of the variant's first png/jpg/jpeg/webp/gif) and, for a spike, `entry` (its first .html). No
  `source` ever (blind rounds stay blind). Optional keys are omitted, never null. The file URLs come
  from `src/lib/decision-studio/urls.ts`, the one encoding `decideUrls.file` / `decideUrls.floorPlan`
  also use, so a server-built URL equals the page's. The Floor Plan hall reads it.
- **Completion** (`src/lib/decision-studio/completion.ts`, pure, client-safe): `completionOf(snapshot)`
  over EVERY decision (the 65 of `DEFAULT_DIMENSIONS`, plus any a genre pack adds), explored or not;
  settled = `confirmed | locked | evidenced | na`, a decision the snapshot lacks is `open`. Answers
  `{ total, settled, open[], byArea[] }` in area order.
- **The completion sheet** (`src/components/decide/CompletionSheet.tsx`, the shared `ui/Modal`):
  opens by itself when the flow finds no other decision waiting on the owner (this replaced the
  "No other decision is waiting on you" line), and from the top bar's "Finish onboarding" (nothing
  open) / "Finish (n open)". Per-area settled of total with a check, the open list (each opens that
  decision in /decide), "Keep deciding" and "Move to the Floor Plan". Moving with open decisions is
  allowed. A game past onboarding (`isPastOnboarding`: phase set and not `concept`, or the fill run is
  in `snapshot.work`) gets "Open the Floor Plan", a plain link that writes nothing.
- **Handoff** (`POST /api/games/[gameId]/studio/handoff` `{}`, human-gated with the `x-poof-gate`
  page token like submit; `src/lib/decision-studio/floorPlanHandoff.ts`): in one transaction,
  `setMeta { phase: 'production' }` only when the phase is empty or `concept` (a later phase is
  kept), `logWork { title: 'Fill the Floor Plan rooms', state: 'planned' }` by the agent (an existing
  run with that title is reused), and a `studio_requests` row with `kind = 'handoff'` and
  `exploration_id = ''` whose direction tells the agent to run `docs/agents/floor-plan-handoff.md`
  for the game, move the run, and settle the request naming the rooms that stayed empty. Answers
  `HandoffResult { floorPlanUrl, phase, workId, requestId }`; the page then opens the Floor Plan.
  **Idempotent: "already handed off" is remembered by that `kind = 'handoff'` request** (any
  state): a repeat answers the same refs with `already: true` and writes nothing. The work row is not
  the record (an agent may log or finish one itself); it is only reused.
