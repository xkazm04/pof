# pof-mcp

A headless **MCP server** that exposes PoF's catalog **pipelines** and the autonomous
**harness** as tools, so you can drive UE5 game-dev tasks directly from the Claude Code
CLI: the same pipelines the app's lab runs, without the page.

It is a **thin adapter** over the running PoF Next.js backend: every tool proxies to an
existing PoF route and unwraps the `{ success, data }` envelope. The backend (its SQLite
and its single shared harness orchestrator) stays the source of truth. A harness run has no
page in the app since 2026-12-22: these tools are where it is started, read and steered.

## Division of labor

| Server | Owns |
|--------|------|
| **pof-mcp** (this) | PoF's *structured* layer: pipelines, derived acceptance, persistence, the harness, the gate-drain |
| **Unreal's own MCP server** (5.8, `unreal-official` in this repo's `.mcp.json`) | *Raw* Unreal ops in a running editor. It took the place of the retired `mcp-unreal` |

The orchestrating Claude composes both. pof-mcp deliberately does **not** duplicate raw
UE control.

## The model: Claude does the work, PoF provides structure + truth

`pof_get_step` returns a **recipe** (canon-prefixed prompt + acceptance contract + UE
asset targets), Claude does the actual generation/UE edits itself (raw Unreal ops through Unreal's own MCP server), then
`pof_submit_artifact` records the work and the **server** derives the pass/pending/fail/
deferred verdict — Claude never self-grades.

## Tools

**Pipeline loop**
- `pof_list_catalogs` — catalogs + ordered steps + entity counts
- `pof_list_entities {catalogId}` — seeded entities + lifecycle
- `pof_get_pipeline {catalogId}` — steps + entities for one catalog
- `pof_preview_hydrate {catalogId}` — a catalog's mechanics as the browser preview reads them
- `pof_get_step {catalogId, entityId, step, direction?}` — the **recipe** (structure + truth)
- `pof_submit_artifact {catalogId, entityId, step, data, ueAssets?}` — submit work → derived verdict
- `pof_get_acceptance {catalogId, entityId?, full?}` — per-step status + rollup, without the stored content unless `full`
- `pof_gate_evidence {catalogId, entityId?, step?, tier?}` — the proof behind drained L3/L4 verdicts, and the rows that have none
- `pof_settle_preview {catalogId, entityId?}` / `pof_settle_apply {…, confirmDrops?}` — re-grade L0-L2 and packaging deferrals from disk (no editor): what would move, then the write, refused when it would drop more verdicts than you confirmed
- `pof_drain_queue {catalogId?, entityId?, tier?, limit?}` — the deferred gates a drain would run, counted per tier and catalog (runs nothing)
- `pof_drain_gates {catalogId?, entityId?, entityIds?, tier?, limit?, executor?, allowSpawn?, …}` — run deferred L3/L4 gates on the live editor (no scope = every deferred gate); a scope that does not parse is refused, never widened

**Harness loop**
- `pof_harness_start {projectPath, projectName, ueVersion, …}` — start plan→execute→verify→checkpoint. Steering levers: `statePath` (a start over an existing state path RESUMES that run), `fork`, `replacePaused` (start over a paused run), `maxIterations`, `targetPassRate`, `passRateBasis` (`verified` default | `self-reported`), `sessionTimeoutMs`, `areaPassThreshold`, `themeDirective` (creative direction, ≤2000 chars), `budgetUsd`/`unlimited`, `maxConcurrent`, `checkpoint`, `ueTests`/`ueTestFilter`, `ueVisual` (the game-runs gate)
- `pof_harness_status {feed?, statePath?}` — run state, progress (incl. `verifiedPassRate` + `selfReportedPassRate`), cost, checkpoints, events; `feed: events|progress` swaps in the raw feeds; `statePath` reads the run bound to that dir from disk (`source:'disk'`, `resumable`) so a post-restart status is never a false `idle`
- `pof_harness_plan` — full game plan
- `pof_harness_control {action: pause|resume, statePath?}` — pass `statePath` so a resume AFTER A SERVER RESTART rehydrates the same run from disk instead of 409ing
- `pof_harness_guide` — generated build guide / learnings
- `pof_harness_runs {limit?, project?}` — run history (newest first)
- `pof_harness_run {runId}` — full plan/progress/guide/cost snapshot of one run
- `pof_harness_run_diff {a, b}` — compare two runs (pass-rate/cost/duration deltas + per-area changes)

**Studio threads** (a Studio thread's Claude session composes the owner's board; `thread` omitted → `inbox`)
- `pof_studio_show {game, thread?, view, params, title?, caption?, span?, focus?}` — place an existing PoF view as a card (or emphasise one); figure-free titles; a refusal comes back as an error with the app's code + reason
- `pof_studio_ask {game, thread?, question, options[2-4], default?}` — an A/B/C question on the decisions board; the answer arrives as the thread's next turn (never wait or poll)
- `pof_studio_ready {game, thread?, verdict, got, weak, calls, media?}` — hand the thread's branch to the Night room (`studio` night) for review; the director merges
- `pof_studio_board {game, thread?}` — the board's cards (with the ids later ops target) and newest ops
- `pof_game_where {game}` — where a game stands (main tip, last night, open decisions, unjudged art)

**Project status** (the Floor Plan; the `status` group, `poof_*` names): the owner's own agent onboards a game and keeps it current. Data plane: `docs/architecture/project-status.md`.
- `poof_status_guide` — the onboarding and upkeep procedure, as instructions to the agent (read once per session)
- `poof_game_register {root}` — register a folder holding `pof.game.json` (`POST /api/games`); a repeat is a no-op
- `poof_status_get {gameId, dimension?}` — a BOUNDED summary: readiness, areas, the dominant item, asked/proposed/open decisions by id (each list capped at 40, the rest counted), ranked problems, pending inbox count; `dimension` returns one decision in full with its problems and history
- `poof_status_write {gameId, op, ...}` — the one write door for decisions, problems, evidence, assets, views, production, work, metrics, thoughts and the Floor Plan's structure, lore and maps (the tool lists every `op` and its fields), passed through to `/status/write`; a refusal is the route's message word for word
- `poof_inbox {gameId}` — the owner's pending clicks, each phrased as `said` (what the owner did) + `todo` (what to bring into line, then ack); never acks
- `poof_inbox_ack {gameId, id, state: applied|failed, note}` — settle one click; 409 when it was already settled

The `UserPromptSubmit` hook that puts pending clicks in front of the agent on the owner's next message is
`hooks/poof-inbox-hook.mjs` (install snippet: [hooks/README.md](./hooks/README.md)).

**Decision Studio** (the `decide` group; `docs/architecture/decision-studio.md`): variants of one design decision for the owner to compare in the Floor Plan's Hall.
- `pof_decide_open {gameId, dimension, question}` / `pof_decide_add_round {gameId, explorationId, direction, variants}` — open the comparison, add up to 12 variants (text, image or a runnable page)
- `pof_decide_list` / `pof_decide_requests` / `pof_decide_answers` / `pof_decide_request_done` — what is open, what the owner asked for and answered, and settling a request

**Model council** (the `council` group): one brief on several model seats. Starting a run spends one model call per seat.
- `pof_council_presets`, `pof_council_run {mode, kind, prompt, outDir, preset or seats, …}`, then poll `pof_council_get {runId}`; `pof_council_runs` finds a run whose id is lost, `pof_council_cancel_seat` stops one seat

The groups `sims`, `ue`, `design`, `assets` and `story` are listed, like every tool, with their arguments and recorded
examples in [TOOLS-REFERENCE.md](./TOOLS-REFERENCE.md).

### What a session is told when it connects

`src/tools/instructions.ts` fills the protocol's `instructions` field: where to start for each group the client enables
(the guide and the inbox in a game's folder, the recipe loop in the pipeline). A client puts it in the model's context.

### Arguments are checked before anything runs

A call is held to its tool's schema at dispatch (`src/tools/validateArgs.ts`): an unknown name, a missing required
argument, a wrong type or a value outside a closed list is answered as an error that names each problem and lists what
is accepted, and no route is asked. Only the top level is checked; the inside of an object or a list of objects is
judged by the app's route. So a schema must never be narrower than its handler.

### Answers are compact and bounded

`src/tools/resultText.ts` turns a handler's answer into text: JSON without indentation, at most 80,000 characters (about
the 25,000 tokens at which Claude Code stops reading). Past that, long lists, maps and texts are shortened, the shape
stays, and a second text block says what was left out and which arguments narrow the call. On the tools that
list a `full` argument, `full: true` turns the cap off; any other tool refuses it.

### Annotations (blast radius)

Every tool advertises MCP `ToolAnnotations` on `tools/list` — `readOnlyHint`,
`destructiveHint`, `idempotentHint`, `openWorldHint` — so a host can tier consent instead
of confirming every call: the reads (`pof_get_*`, `pof_list_*`, status/history/evidence)
are read-only; `pof_submit_artifact`, `pof_ue_compile`/`_run_tests`/`_build`,
`pof_package_preflight`, `pof_economy_simulate` and `pof_gdd_compliance` write; `pof_drain_gates`,
`pof_settle_apply`, `pof_harness_start` and `pof_ue_build_control` are destructive (verdict flips, editor boots, an autonomous
session that spends budget, a running compile stopped), and so are `pof_story_import` and `pof_council_cancel_seat`; `pof_studio_show` and `pof_studio_ask` write, and `pof_studio_ready` is
destructive (a repeat replaces the thread's review card); `poof_status_write` is destructive (`change`,
`reopen` and `na` overwrite a stored answer) and `poof_inbox_ack` / `poof_game_register` write. The hints are claims, pinned to behaviour by `annotations.test.ts`: a
read-only tool may POST only to a route allow-listed in `src/coverage.ts` → `READ_ONLY_POST`,
whose source is checked for write primitives. A tool that reaches no route at all must say so
in `LOCAL_ONLY` with a reason, or the probe refuses its hint as unverified.

### Tool groups (advertised surface)

Every tool sits in exactly one group: `pipeline`, `harness`, `sims`, `ue`, `design`, `assets`, `story`, `studio`,
`status`, `council`, `decide` (`src/tools/groups.ts`). The `pof_tool_groups` meta tool is always visible, and an
operator may trim what a given client sees by setting
`POF_MCP_TOOL_GROUPS` in that client's `.mcp.json` (`"env": { "POF_MCP_TOOL_GROUPS": "pipeline,ue" }`).

Gating is **opt-in and static**: unset, blank or `all` advertises everything, so an
autonomous harness run cannot silently lose a capability it had yesterday. There is no
in-session `activate` — that needs `tools/listChanged`, which clients honour unevenly.
A gated-out tool is REFUSED at `CallTool` with a message naming its group, never silently
run, so "listed" and "callable" stay the same set. `pof_tool_groups` is never gated: it
reports every group, which are hidden, and the tool names inside them, so a trimmed session
can say what it is missing instead of concluding the capability does not exist.

## Build & test

```bash
cd tools/pof-mcp
npm install
npm run build            # tsc → dist/
npm test                 # Layer 0: schema + registry + tools/list parity (no backend)
npm run test:integration # Layers 1–2: contract + quality (needs the backend; skips cleanly if down)
npm run gen:docs         # regenerate TOOLS-REFERENCE.md from live example responses (needs the backend)
npm run gen:docs -- --offline   # the same from the registry alone, keeping the recorded responses
```

A changed, added or removed tool needs `gen:docs` in the same commit: `docs.test.ts` holds the reference to the registry.

- **`npm test`** is backend-free (schema validation, example-coverage guard, `tools/list` parity, and the lists and
  routes this package mirrors, read from the app's source). The root `npm run check:agents` builds and runs it with the
  Poof plugin's tests, and `npm run validate` ends with that.
- **`npm run test:integration`** drives every tool through the real server against a running
  PoF backend: it documents each tool (contract examples) and asserts outcome quality (the
  pipeline recipe walk across all catalogs, simulator sanity, design-truth invariants). Set
  `POF_APP_ORIGIN` to the backend; for isolation start the backend with `POF_DB_PATH` pointing
  at a throwaway DB. See `TEST-PLAN.md` for the full layered strategy and `TOOLS-REFERENCE.md`
  for the generated per-tool reference.

### Live UE growth (`growth.live.itest.ts`)

Tier 1 scans the connected UE project on disk through the MCP (`POF_UE_ROOT` / `POF_UE_MODULE`,
default the PoF project), ratchets non-regression of its class/asset counts, and appends a row
to `GROWTH-LOG.md`. It runs as part of `test:integration` and needs only the project on disk.
Tier 2 drains the growth garden's gates against a **live** editor and is gated on `POF_LIVE_UE=1`
+ the PoF bridge plugin (port 30040) running — it skips with a reason otherwise.

## Register with Claude Code

Add to the orchestration project's `.mcp.json`. The PoF backend
must be running (`npm run dev -- -p 3001` in the app) and `POF_APP_ORIGIN` must match its port.
Put the path of your own Poof folder in `args`:

```json
{
  "mcpServers": {
    "pof-mcp": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/path/to/pof/tools/pof-mcp/dist/index.js"],
      "env": { "POF_APP_ORIGIN": "http://127.0.0.1:3001" }
    }
  }
}
```

The address is `POF_APP_ORIGIN`, else `POOF_APP_ORIGIN`, else `PORT`, else `http://127.0.0.1:3001` (the inbox hook reads
the same two variables and default). When Poof runs with `POF_OPERATOR_TOKEN`, set the same token in this `env` block.

## Requirements

- Node ≥ 18.
- The PoF Next.js app running as a backend daemon (no web UI needed).
- For `pof_drain_gates`: the PoF UE bridge plugin reachable (the app handles this).
