# pof-mcp

An **MCP server** through which an agent keeps a game's facts in Poof and works with its owner: the project status and
the owner's click inbox, the Decision Studio, the model council and the story graphs.

It is a **thin adapter** over the running Poof app: every tool calls an app route and unwraps the `{ success, data }`
envelope. The app and its SQLite stay the source of truth. The server drives no engine and makes no assets: an agent
does that with its own tools and reports the result as facts with their source.

## Tools

**Project status** (the Floor Plan; the `status` group, `poof_*` names): the owner's own agent onboards a game and keeps it current. Data plane: `docs/architecture/project-status.md`.
- `poof_status_guide` — the onboarding and upkeep procedure, as instructions to the agent (read once per session)
- `poof_game_register {root}` — register a folder holding `pof.game.json` (`POST /api/games`); a repeat is a no-op
- `poof_status_get {gameId, dimension?, state?, area?, part?, thought?}` — the read to start a turn with: `next` (what to do, in order, who acts, which call), the owner's waiting items in short, every decision by id with its state and a short answer, unproven claims, open work and what is unreadable (about 1,600 to 7,000 characters). `dimension` is one decision in full, `state`/`area` those decisions with questions and answers, `part` (`problems`, `work`, `rooms`) the rest, or one part of the stored production in full (`acts`, `characters`, `inventory`, `metrics`, `economy`, `achievements`; `id`, `from`) with the `mark` a `setProduction` passes back as `basedOn`. The order of `next` is written in `src/tools/next.ts`
- `poof_status_write {gameId, op, ...}` — the one write door for decisions, problems, evidence, assets, views, production, work, metrics, thoughts and the Floor Plan's structure, lore and maps (the tool lists every `op` and its fields), passed through to `/status/write`; a refusal is the route's message word for word
- `poof_brief_get {gameId, task, about?, tokens?}` gathers task context with a size budget.
- `poof_net_get {gameId, of?, node?, stale?}` reads impact, neighboring facts or the stale list. Use guide topic `net` for the workflow and end the task with status write `report`.
- `poof_rules_get {gameId, state?, rule?, collection?, record?}` reads the current design rule findings. Use `poof_status_guide {topic: "rules"}` for `setRules`, `removeRules`, and examples.
- `poof_series_get {series?, game?, part?, state?, offset?, drift?}` reads series membership, canon and drift. Pass `seriesId` to `poof_status_write` for series writes or `gameId` for `takeOver`, `settleDrift` and `departRule`. The `series` guide covers first canon, stands and record reuse. [Series](../../docs/architecture/series.md)
- `poof_records_get {gameId, collection?, id?, ids?, text?, notText?, whole?, from?}` searches stored records or reads whole pages. Pass the opaque `next` as `from` with the same filters to keep paging with the initial `asOf`. Search hits give up to five places per record and an editable excerpt where applicable. Use `changeRecords` through `poof_status_write` for edits. Successful record writes return a fresh `asOf`.
- `poof_inbox {gameId}` — everything the owner did that waits for the agent (clicks, thoughts, and from the Hall requests, notes, set-aside questions and saved marks), each phrased as `said` (what the owner did) + `todo` (what to do, and the call that settles it); never acks
- `poof_inbox_ack {gameId, id, state: applied|failed, note}` — settle one item of the inbox; 409 when it was already settled or replaced
- `pof_game_where {game}` — where a game stands: main tip, newest night, open decisions; a reader that failed is named and its figure omitted

The `UserPromptSubmit` hook that puts what waits in the inbox in front of the agent on the owner's next message is
`hooks/poof-inbox-hook.mjs` (install snippet: [hooks/README.md](./hooks/README.md)).

**Decision Studio** (the `decide` group; `docs/architecture/decision-studio.md`): variants of one design decision for the owner to compare in the Floor Plan's Hall.
- `pof_decide_open {gameId, dimension, question}` / `pof_decide_add_round {gameId, explorationId, direction, variants}` — open the comparison, add up to 12 variants (text, image or a runnable page)
- `pof_decide_list` / `pof_decide_requests` / `pof_decide_answers` / `pof_decide_request_done` — what is open, what the owner asked for and answered, and settling a request.
  Pass each Hall answer page's `next` as `since`, and keep polling while `more` is true.

**Model council** (the `council` group): one brief on several model seats. A run spends one model call per seat, so it starts only with `confirmed: true`, sent after the owner said yes; without it the tool answers what would run.
- `pof_council_presets`, `pof_council_run {mode, kind, prompt, outDir, preset or seats, …}`, then poll `pof_council_get {runId}`; `pof_council_runs` finds a run whose id is lost, `pof_council_cancel_seat` stops one seat

**Story graphs** (the `story` group): `pof_story_graph` reads a stored decision graph in windows, `pof_story_findings` its
structural proofs, `pof_story_walk` explores it for leads, `pof_story_import` stores one.

Every tool is listed with its arguments and recorded example in [TOOLS-REFERENCE.md](./TOOLS-REFERENCE.md).

### What is gone

On 2026-12-23 Poof stopped connecting to Unreal and Blender, making assets and grading pipeline steps, and the groups
`pipeline`, `harness`, `sims`, `ue`, `design`, `assets` and `studio` left with it. A call of one of their tools answers
with that reason, and so does a client config that still names one of the groups (`src/tools/removed.ts`).

### What a session is told when it connects

`src/tools/instructions.ts` fills the protocol's `instructions` field: where to start for each group the client enables
(the guide and the inbox in a game's folder, how a decision is compared, that a council run spends). A client puts it in the model's context.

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

`pof_decide_answers` pages changes, including explorations with the same timestamp. Pass `next` unchanged as `since`
and keep polling while `more` is true. An exploration too large for a page is returned as a preview marked
`shortened`. The `details` HTTP path returns its full answer among the explorations in that poll.

### Annotations (blast radius)

Every tool advertises MCP `ToolAnnotations` on `tools/list` (`readOnlyHint`, `destructiveHint`, `idempotentHint`,
`openWorldHint`), so a host can tier consent instead of confirming every call. Destructive: `poof_status_write`
(`change`, `reopen` and `na` overwrite a stored answer), `pof_story_import` and `pof_council_cancel_seat`. Open world:
`pof_council_run`, which spends model calls. `annotations.test.ts` holds the hints to the behaviour: a read-only tool
never POSTs, and one that calls no route at all says why in `src/coverage.ts` → `LOCAL_ONLY`.

### Tool groups (advertised surface)

Every tool sits in exactly one group: `status`, `decide`, `council`, `story` (`src/tools/groups.ts`). An operator may trim
what a client sees with `POF_MCP_TOOL_GROUPS` in that client's `.mcp.json`
(`"env": { "POF_MCP_TOOL_GROUPS": "status,decide" }`).

Gating is **opt-in and static**: unset, blank or `all` advertises everything, and so does a list that names no group
that exists. There is no in-session `activate`: that needs `tools/listChanged`, which clients honour unevenly. A hidden
tool is REFUSED at `CallTool` with a message naming its group, never silently run, so "listed" and "callable" stay the
same set. `pof_tool_groups` is never gated: it reports every group, which are hidden, the tools inside them, and the
names in the setting that match no group.

## Build & test

```bash
cd tools/pof-mcp
npm install
npm run build            # an empty dist/, then tsc
npm test                 # no backend needed
npm run test:integration # calls every example against a running Poof (skips when it is down)
npm run gen:docs         # rewrite TOOLS-REFERENCE.md with live example answers (needs a running Poof)
npm run gen:docs -- --offline   # the same from the registry alone, keeping the recorded answers
```

A changed, added or removed tool needs `gen:docs` in the same commit: `docs.test.ts` holds the reference to the registry.

- **`npm test`** holds the schemas, annotations, groups, documents and `tools/list` together, and the lists and routes
  this package mirrors to the app's source (`routes.test.ts`: every route a tool calls exists and exports the method).
  The root `npm run check:agents` builds and runs it with the Poof plugin's tests, and `npm run validate` ends with that.
- **`npm run test:integration`** only reads. It asks for a game this Poof holds in place of the examples' `my-game`. Set
  `POF_APP_ORIGIN` to the app; to stay clear of your own data, start that app with `POF_DB_PATH` at a throwaway file.

## Register with Claude Code

Add to the `.mcp.json` of the project your agent works in. Poof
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

Two places need no path of yours. A session opened in the Poof folder itself gets the tools from the `.mcp.json` there,
which starts `scripts/pof-mcp.mjs`. Poof gives them to its own hidden runs (`src/lib/dispatch/pofMcpConfig.ts`). Both use
what `npm run build` made in this folder, or in the main checkout for a git worktree, and say so when it is not built.

The tool client and inbox hook use the same address. They check `POF_APP_ORIGIN` first, then `POOF_APP_ORIGIN`,
then `PORT`, and default to `http://127.0.0.1:3001`. When Poof runs with `POF_OPERATOR_TOKEN`, set the same token in this `env` block.

## Requirements

- Node ≥ 18.
- The Poof app running (no browser page needed).
