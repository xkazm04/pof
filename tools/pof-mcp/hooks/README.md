# pof-mcp hooks

## `poof-inbox-hook.mjs`: the owner's clicks and requests, on the agent's next turn

Poof cannot start a turn in your own Claude Code session. When you click an option on the Floor Plan, the click
lands at once and waits in the game's **inbox**. This `UserPromptSubmit` hook adds the pending clicks to your next
message, so the agent processes them (`poof_inbox`) and acks them (`poof_inbox_ack`) before anything else.

A **thought** you give your own session arrives the same way (kind `thought`): the hook names it and the call that reads
its brief (`poof_status_get { gameId, thought }`, or `GET /api/games/<id>/thoughts/<thought id>`). Every later move on
it (approved, sent back, resumed, cancelled, finish) is another item; only the newest one per thought waits.

A new round you ask for in the Hall waits as a **Studio request**. The hook reads those too, and names the tools that
serve them (`pof_decide_requests`, `pof_decide_add_round`, `pof_decide_request_done`).

It is plain Node (18+), with no dependencies. It never blocks a prompt: it exits 0 on every path. It makes both reads
at the same time, and each gives up after 1.5 s. It never acks or settles anything itself.

| Situation | What the agent sees |
|---|---|
| No `pof.game.json` above the session's folder and no `POOF_GAME_ID` | nothing |
| No pending clicks and no pending requests | nothing |
| Pending clicks | the clicks (id, kind, decision or problem, what changed, your note) and the instruction to process and ack them, with the HTTP routes to use when the `poof_*` tools are not connected |
| Pending Studio requests | their count, each direction in one line, and the tools (or HTTP routes) to serve and settle them |
| Poof not running, or it refused a read | one line saying what was not checked this turn; what the other read returned is still shown |

### Install it in your game repo (only with the owner's consent)

Claude Code does not let an agent write its own settings files without a permission prompt, and a headless session
refuses outright. So the agent shows the owner the snippet below and the owner saves it, or approves the prompt.

Add this to the game repo's `.claude/settings.local.json`. That file holds personal settings and is not meant to be
committed; use `.claude/settings.json` instead to share the hook with the team. Replace the path with where your Poof checkout
lives.

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"C:/path/to/pof/tools/pof-mcp/hooks/poof-inbox-hook.mjs\"",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

`UserPromptSubmit` takes no `matcher`. `timeout` is in seconds, and the default is 30.

### Settings it reads (all optional)

| Variable | Default | Meaning |
|---|---|---|
| `POOF_GAME_ID` | the `id` in the nearest `pof.game.json`, searching upward from the session's `cwd` | which game's inbox to read |
| `POOF_APP_ORIGIN`, then `POF_APP_ORIGIN` | `http://127.0.0.1:3001` | where Poof runs |
| `POF_OPERATOR_TOKEN` | none | sent as `x-operator-token`, which is what Poof's operator guard checks when a token is configured |

### Output contract

Source: the Claude Code hooks reference, https://code.claude.com/docs/en/hooks (checked 2026-12-17).

- **Input.** The hook reads JSON on stdin: `session_id`, `transcript_path`, `cwd`, `permission_mode`,
  `hook_event_name`, `prompt`.
- **Output.** On exit 0 it prints
  `{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"..."}}`. Claude Code adds
  `additionalContext` to Claude's context beside the prompt.
- **Size.** Context is capped at 10,000 characters. This hook stays under 9,000, lists at most 20 clicks and
  10 requests, and counts the rest.
- **Exit 2** would block the prompt. This hook never uses it.

Test: `src/poof-inbox-hook.test.ts`. It runs the script against a local HTTP stub and checks the no-items, items
and unreachable cases, and imports it with an injected fetch for the two reads (one, both, one failing).
