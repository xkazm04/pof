# For agents: bring your user's game into Poof

You are an LLM agent: Claude Code, Codex or similar. Your user has a game, and they have cloned Poof and asked you to put the game into it. This page is for that job. If you are developing Poof itself, read `.claude/CLAUDE.md` instead.

## What Poof gives your user

Poof keeps the **project status** of a game, whatever its engine. The status has four parts:

- **Design decisions:** 67 decisions in ten areas, each with a state, an answer and the file it came from.
- **Problems:** each with a cause and whose move it is.
- **Evidence and assets.**
- **A history** that is never rewritten.

The user sees the status as the **Floor Plan** page.

- **You write the status**, through Poof's MCP tools.
- **The user mostly talks to you**, in chat.
- **When the user clicks an option on the Floor Plan,** the click lands at once and waits in the game's inbox. You process it on their next message.

## Steps, in order

### 1. Is Poof running?

```
curl -s http://127.0.0.1:3001/api/games
```

A JSON answer with `"success":true` means it is up. Otherwise start it from the Poof checkout, in the background:

```
npm run dev -- -p 3001
```

**Port 3001 is the convention.** Plain `npm run dev` takes port 3000, where other tools often live. The first page load compiles for up to a minute.

If `node_modules` is missing, run `npm install` first.

### 2. Connect Poof's tools to this session

Poof's MCP server is `tools/pof-mcp`. If `tools/pof-mcp/dist/index.js` is missing, build it first: `npm install && npm run build` in that folder.

Register it from the **game's** folder. The default scope is local to this project, so nothing is committed:

```
claude mcp add pof-mcp -e POF_APP_ORIGIN=http://127.0.0.1:3001 -e POF_MCP_TOOL_GROUPS=status -- node "<poof>/tools/pof-mcp/dist/index.js"
```

The tools (`poof_*`) appear in the **next** session or turn. Tell the user that, and continue when they reply.

Without MCP, the same operations exist over HTTP. See `docs/architecture/project-status.md`.

### 3. Read the procedure and follow it

Call `poof_status_guide`. It is the authoritative procedure. It covers:

- registering the game folder (a `pof.game.json` you propose to the user before writing it);
- drafting each decision from the game's own files, citing the source;
- flagging stale or conflicting facts as problems with a cause;
- importing evidence and assets;
- asking the user, one question at a time, about what no file answers;
- processing the inbox every turn.

**A game that is already built into Poof** (`pof`, `gtai`) is still onboarded this way, under a new id of its own, for example `rtai-uprising`. Poof refuses the built-in ids for registration. The built-in wiring is older and has no project status.

### 4. Offer the inbox hook (only with the user's consent)

The hook adds the user's pending Floor Plan clicks to their next message, so they never have to repeat a click in chat. To install it, see `tools/pof-mcp/hooks/README.md`: one entry in the game repo's `.claude/settings.local.json`.

### 5. Show the user their Floor Plan

Open `http://localhost:3001/layout?v=cockpit` and pick the game in the **GAME** selector. Use `localhost`, not `127.0.0.1`: the dev server serves its page scripts only to `localhost`.

## What not to do

- **Do not confirm or lock a decision on the user's behalf.** Propose, and let them confirm, in chat or on the page.
- **Do not invent an answer** no file or person gave. Ask.
- **Do not edit Poof's own code** to make the game fit. Report what is missing.
