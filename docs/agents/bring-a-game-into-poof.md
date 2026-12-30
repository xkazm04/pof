# For agents: bring your user's game into Poof

You are an LLM agent: Claude Code, Codex or similar. Your user has a game, and they have cloned Poof and asked you to put the game into it. This page is for that job. If you are developing Poof itself, read `.claude/CLAUDE.md` instead.

## What Poof gives your user

Poof keeps the **project status** of a game, whatever its engine. The status has five parts:

- **Design decisions:** 65 decisions in eight areas, each with a state, an answer and the file it came from.
- **Problems:** each with a cause and whose move it is.
- **Records:** what the game is made of (items, enemies, levels, tracks: whatever it has), in collections you name in the game's own words, each with the state of its parts.
- **Evidence and assets.**
- **A history** that is never rewritten.

The user sees the status as the **Floor Plan** page: a plan with one room per part of the game, and a **Hall** that lists what waits for them.
The rooms are drawn from the decisions, the records and the production facts you write. Poof reads the game and shows it; it does not build, test or change it. That is your work.

- **You write the status**, through Poof's MCP tools.
- **The user mostly talks to you**, in chat.
- **When the user clicks an option on the Floor Plan,** or asks, notes or sets something aside in the Hall, it lands at once and waits in the game's inbox. You process it on their next message.

## If the game does not exist yet

Your user may have only an idea, with no folder and no files. Then the chat is your only source. Do this first, then the steps below with the new folder as the game folder.

1. **Agree the idea, the genre and the platforms** with the user. Poof has genre playbooks in `docs/knowledge/genres/` (jRPG, cRPG, action RPG, strategy and more) and mechanic cards in `docs/knowledge/mechanics/`. Read the ones that fit and use them for your suggestions.
2. **Choose the engine** with the user. `engine.kind` is one of:
   - `ue5`, `unity` or `godot`: the game lives in that engine; Poof keeps its status.
   - `other`, with the engine's name: `{ "kind": "other", "name": "Bevy" }`. Any engine works, Poof manages them all alike.
   - `web`: a browser game. Poof's own browser engine can run it, and such a game can go to the marketplace. See `docs/architecture/standard.md`.
   - `story`: a decision story on Poof's story engine.
3. **Only for Poof's own browser or story engine: choose a framework pack.** For every other engine leave `framework` out. Two exist, in `standard/knowhow/frameworks/`: `web-action` (browser action games, also cRPG, jRPG and tactics) and `decision-story` (decision stories). Poof does not check the `framework` id, so a made-up id registers without error and helps nobody. Use one of the two.
4. **Create the game folder outside the Poof repo** and run `git init` in it. Propose `pof.game.json` to the user, and write it only after they agree:

   ```json
   {
     "format": "pof.game/1",
     "id": "my-game",
     "title": "My Game",
     "framework": "web-action",
     "engine": { "kind": "web" }
   }
   ```

   The game repo holds the game, every asset the game uses, and this file. What only helps to manage or make the game (variants, concepts, references, captures) lives in Poof (`~/.pof/games/<id>/`).
5. **Register and onboard.** Do steps 1 and 2 below from the new folder. When you connect the tools, set `POF_MCP_TOOL_GROUPS=status,decide,council` so the Decision Studio tools come too. Register the folder, then `setMeta`. Write each answer the user already gave in chat as `confirm` with `source: "chat"`, and your own drafts as `propose`. If the user answers several questions in one message, write them all.
6. **Use the Decision Studio for decisions worth comparing**, such as art, animation and combat feel. Open one with `pof_decide_open`, add variants with `pof_decide_add_round`, or have a council of models make them: `pof_council_presets` lists the seat sets, `pof_council_run` says what a run would use, and each seat costs one model call. Tell the user that and ask; only after their yes call it again with `confirmed: true`, which starts it. Tell the user the link to the Floor Plan's Hall, where they compare and pick: `http://localhost:3001/?g=<id>&at=hall`. A pick there becomes the decision's answer and reaches you through the inbox.
7. **Finish onboarding on the Floor Plan.** When the user's onboarding decisions are settled, the Hall offers **Move to production: hand off to the agent**. The press leaves you a request: fill the rooms by [floor-plan-handoff.md](floor-plan-handoff.md), so the Floor Plan opens full instead of empty.
8. **The first playable.** On the web engine, run `npm run play -- <game folder>` from the Poof folder. It needs a `game.poof.json` (the engine's content manifest) in the game folder; copy the shape from `standard/packages/engine-play/sample/`.

## Steps, in order

### 1. Is Poof running?

```
curl -s http://127.0.0.1:3001/api/games
```

A JSON answer with `"success":true` means it is up. An answer that says this Poof is private means it is up and takes you for another
machine (a session in WSL or a container): the user starts Poof with `POF_OPERATOR_TOKEN` set, and you send the same as `x-operator-token`.

Otherwise **ask the user to start it in a terminal of their own**, and wait for them to say it is up:

```
cd <poof>
npm run dev -- -p 3001
```

Do not start it from your own session, not even in the background. A server your session started stops when the session ends, or when the tool's time limit runs out; the Floor Plan then goes dark between the user's messages. A headless session may also wait on it until that limit, which can be hours.

**Port 3001 is the convention.** Plain `npm run dev` takes port 3000, where other tools often live. The first page load compiles for up to a minute.

If `node_modules` is missing, the user runs `npm install` first.

### 2. Connect Poof's tools to this session

Poof's MCP server is `tools/pof-mcp`. If `tools/pof-mcp/dist/index.js` is missing, build it first: `npm install && npm run build` in that folder.

Register it with the game's folder as the **current directory**. The default scope (`local`) records the server for the folder the command runs in, and only that folder, in the user's private Claude config; nothing is committed. Run from anywhere else, it connects the wrong folder:

```
cd <the game folder this session runs in>
claude mcp add pof-mcp -e POF_APP_ORIGIN=http://127.0.0.1:3001 -e POF_MCP_TOOL_GROUPS=status,decide,council -- node "<poof>/tools/pof-mcp/dist/index.js"
claude mcp get pof-mcp
```

`claude mcp get` shows the folder it was recorded for. Check that it is this session's folder.

The tools (`poof_*`) appear only in the **next session** started in that folder; a resumed or continuing session may not see them. Tell the user that.

**Until the tools appear, use HTTP.** Every tool has a route on the same origin; see `docs/architecture/project-status.md`:

| Tool | HTTP |
|---|---|
| `poof_game_register` | `POST /api/games` `{ "root": "<game folder>" }` |
| `poof_status_get` | `GET /api/games/<id>/status` |
| `poof_status_write` | `POST /api/games/<id>/status/write` |
| `poof_rules_get` | `GET /api/games/<id>/rules` (filter by state, rule, or collection and record) |
| `poof_records_get` | `GET /api/games/<id>/records` (`text`, `notText`, `whole`, `ids`, `collection`, `id`, `from`) |
| `poof_inbox` | `GET /api/games/<id>/status/inbox?state=pending` |
| `poof_inbox_ack` | `POST /api/games/<id>/status/inbox/ack` `{ "id", "state": "applied" \| "failed", "note" }` |

Do not wait for the tools before continuing.

### 3. Read the procedure and follow it

Call `poof_status_guide`. It is the authoritative procedure. It covers:

- registering the game folder (a `pof.game.json` you propose to the user before writing it);
- drafting each decision from the game's own files, citing the source;
- flagging stale or conflicting facts as problems with a cause;
- importing evidence and assets;
- asking the user, one question at a time, about what no file answers;
- starting every turn with `poof_status_get` (what to do next) and processing the inbox.

Read `poof_status_guide { topic: "rules" }` when the owner decides something many records must keep to. Read broken rules after changing records and before reporting work done.

Before editing records, search words and references with `poof_records_get` and read complete pages. Use `changeRecords` to edit the current records, then search again for words and ids that should be gone. For production, read `poof_status_get { gameId, part }` (`acts`, `characters`, `inventory`, ...). `setProduction` replaces each part you give whole.

Without the tools, read the same text from `tools/pof-mcp/src/tools/status.ts` (the guide string), and make each call over HTTP as in step 2.

#### After drafting: fill the rooms

Once the decisions are drafted, write what the game is made of as records: one `{ op: "setRecords", collection, label, parts, records }` for each kind of thing the game has. Every collection becomes a room and every record a page. Then import the asset files. **An asset the game uses is a file in the game's own folder; a file that only helps to make it goes to `~/.pof/games/<id>/`.** The folder decides which of the two a file is, and the answer names every path found in neither.

**Make the files visible.** A page plays `mp4` and `webm` and turns `glb`, `gltf`, `fbx` and `obj`. It cannot open what only a tool opens (`.uasset`, `.blend`, `.prefab`). For those, export a preview into Poof's folder under the file's own whole path: `~/.pof/games/<id>/previews/Content/Props/SM_Lamp.uasset.glb`. A `.png` or `.mp4` works the same way. Name the original file in the record, not the preview.

Then write the production. Most of the plan's rooms are drawn from it, the same way for every game: `{ op: "setProduction", acts, characters, inventory }`.

- `acts`: the acts in play order, with their quests or story beats.
- `characters`: every character with its visual, animation and sound items.
- `inventory`: the art and sound groups. Each group has a `kind` and becomes a room of its own. Every art item has a picture.

Every state comes from a file you opened. Then:

- **Tech:** record each indicator as you measure it with `{ op: "recordMetric", id, label, kind, value, unit, target?, better?, device?, note }`: engine and toolchain versions, frame rate, build size, test counts.
- **Work:** log each piece of work with `{ op: "logWork", title, state: "planned" | "running" }` and finish it the same way. It shows in the Hall, under Operations.
- **Vision:** this room lists the vision, ship and rights decisions. It needs no write of its own.

`setView` is stored, but no page draws it: write no view. The launch countdown (`setMeta` with `launchAt`, `launchLabel`, `milestones`) shows in Vision; write it only when the game's own files give dates. The guide's "Production" and "Tech indicators" sections have the shapes and the rules (honest labels, a real gap marked `missing` or `todo`, no invented numbers).

**If the game's folder has moved**, keep the `id` in `pof.game.json` as it is: the decisions, records and proofs are kept in Poof under it, so nothing is lost. You cannot point Poof at the new folder. Ask your user to open Poof, choose **Add a game** in the game switcher (or open that game) and give the new folder.

**The ids `pof` and `gtai` are taken**: they are built into Poof, and registration refuses them. Choose another, for example `my-game-2`. If the game's own tools write evidence files (gate, lint and test results as JSON), the `gameId` in them must be the `id` in `pof.game.json`: a file that names another game is refused, never read as this game's result.

### 4. Offer the inbox hook (only with the user's consent)

The hook adds the user's pending Floor Plan clicks to their next message, so they never have to repeat a click in chat. It goes in the game folder's `.claude/settings.local.json`, which is personal and not committed. The snippet is in `tools/pof-mcp/hooks/README.md`.

**Show the user the snippet and let them save it**, with the absolute path to their Poof checkout filled in. Claude Code does not let you write its settings files without a permission prompt, and a headless session refuses outright. If they prefer, try the write once so they can approve the prompt. Do not work around a refusal.

Until the hook's text reaches you, which may not happen before the user's next session, call `poof_status_get` yourself at the start of each turn.

### 5. Show the user their Floor Plan

Open `http://localhost:3001/?g=<id>`. The address without `?g=` opens the game looked at last; the header switches between games. Use `localhost`, not `127.0.0.1`: the dev server serves its page scripts only to `localhost`.

## What not to do

- **Do not confirm or lock a decision on the user's behalf.** Propose, and let them confirm, in chat or on the page.
- **Do not invent an answer** no file or person gave. Ask.
- **Do not keep an asset the game uses in Poof's folder**, and do not put a concept or a capture into the game's repo.
- **Do not edit Poof's own code** to make the game fit. Report what is missing.
- **Do not leave scratch behind.** Runs keep scratch in Poof's file area, never in the game repo, and are closed when
  their deliverables are in: [run-hygiene.md](run-hygiene.md).

Before working on an existing game, ask `poof_brief_get` for the task and pass any known node ids in `about`. Before
changing a node, read its impact with `poof_net_get { gameId, of: [...] }`. At the end, send one `poof_status_write`
with `op: "report"` and review the findings it returns. The `net` guide shows the calls.
[Game net](../architecture/game-net.md)
