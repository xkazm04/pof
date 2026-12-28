# The model runs that Poof starts

Most work on a game happens in the owner's own Claude Code session, which talks to Poof through pof-mcp. Poof itself starts an
agent in two places only, and a script starts Codex. (Speech for the Voice page is another matter: see
[game-workspaces.md](game-workspaces.md).)

| Who starts it | What runs | Code |
|---|---|---|
| A thought the owner sent ([dispatch.md](dispatch.md)) | one Claude Code session in the game's worktree | `src/lib/dispatch/runner.ts` over `src/lib/claude-terminal/cli-service.ts` |
| A council run ([decision-studio.md](decision-studio.md)) | one Claude Code or Codex process per seat | `src/lib/council/seats/` |
| An agent, from a shell | a Codex task in its own worktree | `scripts/codex/dispatch.ts` over `src/lib/codex-exec/` |

Each spends the owner's subscription or credits. Nothing starts by itself: after a restart a thought waits for **Resume**.

## A Claude Code session (`cli-service.ts`)

`startExecution(projectPath, prompt, resumeSessionId?, onEvent?, options?)` runs `claude -p -` with the prompt on stdin and reads its
stream-json output. The thought runner is its one caller.

- **Options**: `model`, `effort`, `attribution` (what the spend row says it was for), `mcpConfigPath` (the session then loads only that
  file's servers), `logDir`. With `logDir` set, a missing working folder is an error, never created.
- **It runs without permission questions** (`--dangerously-skip-permissions`). What limits it is the worktree it works in and
  the fence that is checked after each turn (`src/lib/dispatch/thoughtFence.ts`).
- **It uses the subscription.** What would bill an account instead, and the marks of a Claude session Poof itself was started
  from, are taken out of its environment (`CLAUDE_STRIP_ENV` of `@pof-std/bridge`, one list for every start of `claude`).
  Everything else stays, `POF_OPERATOR_TOKEN` and the provider keys too: a game's own tools and recipes read them.
- **It waits for its subagents.** Claude Code gives up on background subagents after 10 minutes and throws their work away;
  `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` takes that limit off, and the 100 minutes below are the bound.
- **On Windows** it starts `claude` through cmd.exe, which finds the npm shim as well as the native install. `quoteArgsForCmd` quotes an argument with a space and refuses one that holds
  a character cmd.exe would act on.
- **Events**: `init`, `text`, `tool_use`, `tool_result`, `result`, `error`. An exit with code 0 and no result is an error.
  A failed run says why (`runFailure`, `result-metrics.ts`): `detail` holds the CLI's own words, or the last it printed, and
  `conversationGone` is set when the session to resume is no longer on this computer (Claude Code deletes old ones).
  A `result` is not the end: a run that left work in the background goes on and gives another. The run is over when its
  process closes.
- **It ends** after 100 minutes at the latest (`UI_TIMEOUTS.cliExecutionTimeout`), or with `abortExecution`; both stop the whole
  process tree (`src/lib/process-tree-kill.ts`, on Windows `killTree` of `@pof-std/bridge` with the run's start time, so a
  process that was just starting is ended too).
- **It costs one row** in `cli_spend`, whatever the end was ([state-and-persistence.md](state-and-persistence.md)),
  written when it is over: the cost of its last result, the tokens and working time of all its results. A run
  that ends without its result (stopped, killed) has no cost: it stores 0, read as "not known", with the tokens its
  messages reported before it stopped. A run names its game only as a thought's part (`sessionKey` `<game>/<thought>`);
  `spendShare.ts` counts a game's known share from that and gives no game any part of the rest.

The model and effort come from `thoughtModel()` (`src/lib/model-policy.ts`): Opus at medium effort, unless the table `model_policy`
holds another choice under `agent-session`.

## Codex as a reviewed executor (`scripts/codex/dispatch.ts`)

An agent can hand well-specified work to OpenAI's `codex` CLI and review what comes back.

```bash
npx tsx scripts/codex/dispatch.ts run <task.json>
```

| Command | What it does |
|---|---|
| `run` | makes a worktree `<POF_CODEX_HOME>/wt/<id>` on the branch `codex/<id>`, writes the brief, runs the task |
| `diff` | shows everything the task changed since the worktree was made, commits included |
| `resume` | sends the same session more instructions |
| `land` | puts the patch into the working tree. It refuses a file with somebody else's changes and does not commit |
| `discard` | removes the worktree |
| `record`, `stats` | the verdict on a task, and how often each kind of task was accepted |
| `list` | the runs, with those whose process died |

`POF_CODEX_HOME` is `../pof-codex` by default. In `src/lib/codex-exec/`: `routing.ts` picks model and effort from the task's tier (`bulk`, `complex`,
`visual`), `brief.ts` writes the repo's rules into every brief and asks for a report with deviations and open questions,
`args.ts` holds the argument traps, `events.ts` reads the stream, `ledger.ts` keeps the score and `meter.ts` stops new
text tasks when 75 % of the weekly allowance is used. The runner stops a task that says nothing for ten minutes
(`POF_CODEX_STALL_MIN`) or runs past its limit, and records how it had to be stopped.

Codex is told not to commit. The agent that started it reads the diff, lands it and commits it.
