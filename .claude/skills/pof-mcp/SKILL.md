---
name: pof-mcp
description: Work with a game's owner through Poof from Claude Code - read the owner's click inbox, record the game's facts with their source (the Floor Plan), put design decisions up for comparison in the Decision Studio, run a model council, read story graphs. Use when the session has poof_* or pof_* tools, when asked to "bring this game into Poof", "check the Poof inbox", "update the Floor Plan", "open a decision", or when a poof_*/pof_* call returned an error you need to recover from.
---

# pof-mcp operator guide

`pof-mcp` is a thin stdio adapter over the running Poof app (`POF_APP_ORIGIN`, default `http://127.0.0.1:3001`). Poof
holds a game's decisions, facts and proof, and its owner answers there. It drives no engine and makes no assets: do that
work with your own tools and report it as facts. Arguments and example answers: `tools/pof-mcp/TOOLS-REFERENCE.md`.

## Every turn in a game's folder

1. **`poof_status_get {gameId}` first** (the id in `pof.game.json`). Its `next` says what to do in order and who must
   act.
2. When the owner did something (`owner`), read it in full with `poof_inbox {gameId}`: clicks, thoughts, and from the
   Hall requests, notes, set-aside questions and saved marks. Do each item's `todo`, then
   `poof_inbox_ack {gameId, id, state, note}`. Nothing acks for you. The `UserPromptSubmit` hook in
   `tools/pof-mcp/hooks/` may already have listed the items in the message.
3. `pof_decide_requests` lists the requests alone, and `pof_decide_answers {gameId, since}` every question's history of
   picks and notes.

## Facts (the `status` group)

- `poof_status_guide` once per session: the full procedure. `poof_game_register {root}` adds a folder that holds a
  `pof.game.json`; show the owner the manifest before you write it.
- Read before you write. `poof_status_get {gameId}` shortens answers; `dimension` reads one decision in full, `state`
  or `area` a group of them, `part` the problems, work runs or room data. `part` also reads one production part whole (`characters`, `acts`, ...):
  change it, write it back with `basedOn: { <part>: mark }`, because `setProduction` replaces the part. `pof_game_where {game}` counts where the game stands; a figure it omits is unknown, not 0.
- `poof_status_write {gameId, op, ...}` is the one write door. **Every fact names its `source`**: the file, the run or
  the owner's words. Propose decisions, never confirm them for the owner.
- The story world: `poof_status_guide {topic: "lore"}` says the format. `setLore` writes it whole the first time,
  `changeLore` changes single entries, `poof_status_get {part: "lore"}` reads it back (`section`, `id`). Send no counts.
- What the game is made of goes into collections you name in the game's own words: `setRecords`, after `poof_records_get`. **An
  asset the game uses is a file in the game's own folder; what only helps to make it goes to `~/.pof/games/<gameId>/`.** The
  folder decides which of the two a file is.
- **Never mark your own work proven.** A check passes on a file Poof can read (a test report, a log, a capture) from a
  commit Poof can name. Record that evidence, or say the check has not run.

## Decisions (the `decide` and `council` groups)

- `pof_decide_open {gameId, dimension, question}`, then `pof_decide_add_round` with 1-12 variants (text, an image or a
  self-contained page). The owner compares them in the Floor Plan's Hall (`/?g=<gameId>&at=hall`) and picks. Give the
  owner that link; never pick for them.
- Pictures the owner must judge go to the Hall as a round of a question (`pof_decide_open`, `pof_decide_add_round` with
  `copyFrom`), no longer to a folder for the Art page; they may keep several, and the answer lists them all.
- `pof_council_run` puts one brief on several model seats and **spends one model call per seat**: without `confirmed: true` it
  only answers what would run. Tell the owner that, and send `confirmed: true` only after their yes. Poll `pof_council_get`; `pof_council_runs` finds a run whose id you lost.

## Story graphs (the `story` group)

`pof_story_findings` gives structural proofs. `pof_story_walk` gives leads to reproduce, never defects.

## When a call fails

| Answer | Do |
|---|---|
| `PoF backend not reachable at ...` | start Poof (`npm run dev -- -p 3001` in its folder) or set `POF_APP_ORIGIN` to its port |
| `... which is not a Poof answer` | another app has that port: set `POF_APP_ORIGIN` to Poof's address, reconnect |
| `... did not answer ... within`, `closed the connection` | the work may have happened: read the state before you call again |
| `... was not run: ...` | an argument is unknown, missing or of the wrong type; the message lists what is accepted |
| 409 from a write | the decision is locked, or a newer click or an expiry settled it: read it again, never repeat the call unchanged |
| any other refusal | it is the app's own reason, word for word: fix the call |
| `... is in the "..." group, which is not enabled` | `pof_tool_groups` lists the groups; the owner changes `POF_MCP_TOOL_GROUPS` and reconnects |
| `... was removed on 2026-12-23` | the engine, pipeline, asset, simulator and Studio thread tools are gone and nothing replaces them |
