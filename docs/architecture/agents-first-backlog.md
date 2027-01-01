# Agents first: what Poof adds so that agents make a game faster and better

**Status: accepted by the owner 2026-12-31. First: 1, 2, 5, 8 and 6.** Two views joined: Claude's (Opus 5.6) and Astra's (GPT 6.3), each formed alone, from the code
of Poof and from what two months of RTAI left behind. Where they differ, section 6 says so.

Games are made almost wholly headless by Claude and GPT agents, several at once, for hours, with nobody watching. The owner gives
decisions and ideas, here or in Athena. So Poof is judged by two questions: **how soon does a fresh agent make a right next move, and how hard
is it for any agent to leave a false certainty behind.**

| Who | Does |
|---|---|
| Athena | queues goals, starts agents in worktrees, shares the computer between them, merges |
| The game | holds its code, its bots, its tests, its captures |
| **Poof** | holds what is known about the game, what could make it untrue, and what would settle the next question. New: ships the tools every game would otherwise build again |

## 1. What agents lost the most to (RTAI: 13,862 commits in 8 weeks)

There is no total of lost hours. These are measured pieces of it; paths are in the RTAI repository.

| | Evidence |
|---|---|
| **Waiting for proof** | 22 gates: median 919 s, longest 2,702 s, each with the lane's only engine (`docs/week/2026-12-01/09-code-health/PLAN.md`). 210 of 228 flakes came from one test. "CONTENDED" stands on 877 lines of reports |
| **Proof of the wrong thing** | Stale binaries kept three tests red in every worktree for a month (`tools/native/build.mjs`). A misspelt flag read as empty, so before and after were the same file (`tools/style/launch_flags.mjs`). A film of 66 minutes first showed a lab board at 2.4 and 3.2 m/s and not the game at 6.75 and 9.3 (`docs/day/2026-11-23/n24-motion/REPORT.md`) |
| **Finding out what hangs together** | Of 39 merges 19 met in the debt baseline, 14 in the launch arguments, 13 in the gauntlet (same plan, 2.4). An asset request lay unread for over an hour |
| **Starting again after a cut** | One dead session cost 38 minutes, one 50, one rate limit about 4 hours. `docs/decisions.md` has 1.45 MB and 481 "re-check when" that nobody re-checks |
| **Weak experiments** | Ten balance changes made and undone in two cycles; the noise was three times the effect. A real speed gain was undone because six pairs could not show it |
| **Nobody looked or listened** | "Not heard by a human, any of it" (`docs/day/2026-11-03/audio/REPORT.md`). Art judged at 64 px/m and lost at 32 (`KILLS.md`) |

RTAI answered with about 25 good tools of its own. A game that starts from scratch would build them a second time.

## 2. What is here already, and where it stops

The task brief, the net of records with impact and staleness, rules, studies, the inbox and combat results work and are reached over MCP. They stop here:

- **An empty file proves.** Closed 2027-01-01 (item 1a): a check file proves only what it says ([project-status.md](project-status.md), "Proven"). Until then a
  report that says "passed" beside a file holding `{}` proved a decision. Left of item 1: who made a result and who checked it is not kept, so one run can still do both.
- **The net knows no code.** Records, decisions, rules, lore, quests, assets: yes. Files, scenes, tests, commits: no (`src/lib/game-net/net.ts`).
- **What Poof reads from the game does not reach the agent.** Check results and history are read for the pages; no MCP tool has them, and `metrics` and `artifacts` of a
  check file are dropped (`src/lib/games/evidence/gameChecks.ts`).
- **Only the last result.** One file for each kind: no history, no duration, no flakes. A missed target raises nothing.
- **A worktree is invisible.** Proof made on a branch is not seen until it is merged. No claim, no lease, no session on what somebody works on.
- **Knowledge is not asked.** Craft, genres, traps and 9 KB of lessons lie in `docs/`, and no tool returns them.

## 3. The backlog

Size: S a run, M two to four runs, L more, cut into goals first. "Helped" is how one would see it.

### Wave 1: nothing false stays (before the new game's first week)

| # | What | Built on | Size | Helped / useless when |
|---|---|---|---|---|
| **1** | **Proof that was read.** A check file counts only when it parses as `pof.evidence/1`, names the tested commit and says what it counted; zero counted is no pass. New verdict **unverifiable** beside pass and fail. Each result keeps who made it and who checked it; one and the same run cannot do both. `{}` proves nothing any more | `game-status/proof.ts`, `games/evidence/*`, `contracts/src/evidence.ts` | L | planted false proofs that still pass: none / the checker's name is only self-declared |
| **2** | **Agents read what Poof reads.** `poof_checks_get`: last results, age in commits, metrics, artifacts, the game's recent history | `floor/read/ownChecks.ts`, `gameHistory.ts` | S | agents stop running a check whose result stands / nobody writes check files |
| **3** | **Every run of a check is kept** (`gs_check_runs`): time, duration, commit, computer, busy or quiet, failures by name. From it: flaky tests, "red since", slowest checks | 2, `gs_history` | M | repeated diagnosis of a known failure / a real fault waved through as a known flake |
| **4** | **Budgets that speak.** A target missed or a number worse than its own noise becomes a line in `next` and a problem, with the commits in between | `recordMetric`, `production.ts` | S | regressions found by a run and not by the owner / numbers from a busy computer |

### Wave 2: the first day of a game

| # | What | Built on | Size | Helped / useless when |
|---|---|---|---|---|
| **5** | **The game kit** (`standard/packages/kit`, command `poof-kit`): the tools of RTAI that fit any game, run by the agent in the game's folder, with or without Poof open. First the nearly finished ones: checks on a snapshot of a commit, writing `pof.evidence/1`; labelled contact sheet; same-moment before and after; paired A/B for speed; cited paths exist; clash with sibling branches | RTAI `tools/gate`, `lib/snapshot`, `film/{sheet,compare}`, `perf/ab`, `evidence/cites`, `merge/clash` (about 1,500 lines) | L | hours until the new game has a first repeatable check / each engine bends it until it fits none |
| **6** | **What a game can do for its agents** (`pof.capabilities/1`, `poof-kit doctor`): fixed tick, seed, scripted input, state hash, launch by scene, capture, unknown flag refused, build stamp. The doctor tries each and plants one fault that has to be found | `contracts/src/game.ts`, new-game guide | M | capabilities that work on day one / demanded before anything is playable |
| **7** | **A Godot + C++ start** that passes the doctor, with the traps already closed: per-system random streams, one registry of flags, native build stamp, tests that restore shared state, LFS and line endings before the first content | `packages/start`, `RTAI/STANDARDS.md` | L | lessons learnt again: none of the 14 listed in RTAI / it becomes a second RTAI |
| **8** | **Lessons that come along** (`gs_lessons`, `poof_lessons_get`): when it applies, what happened, what helped, how measured, when to forget it. In the brief by path and task. Seeded with RTAI's | `docs/knowledge`, `harness-learnings.md`, `series/carry.ts` | M | the same mistake in the next game / one game's habit becomes law |

### Wave 3: the right start of every run

| # | What | Built on | Size | Helped / useless when |
|---|---|---|---|---|
| **9** | **A brief that goes on where one stopped.** `poof_brief_get` takes `paths`, `run`, `since`; a checkpoint of at most 2,000 characters: idea, commits, what was tried and dropped, open checks, next step | `game-net/brief.ts`, `answers.ts` | M | minutes and tokens to the first useful change / it becomes another journal |
| **10** | **Code and scenes in the net** (`gs_source_edges`): scenes, scripts, native bindings, tables, tests, each edge with its place and how sure. Read by the kit in the game's folder, so Poof starts no engine | `game-net/read.ts`, RTAI `tests/reach_index.mjs` | L | known consumers found on 50 old changes / an incomplete map that looks complete |
| **11** | **What does this diff affect?** From a commit range to records, decisions, checks, captures and measurements to look at again; what is not known is said | 10, `affects.ts`, `stale.ts` | M | missed consumers, and needless re-runs / it always says "everything" |
| **12** | **Which checks, and how long.** `poof_test_plan_get`: exact commands, why, usual duration, what has to run whole at a merge. Now and then a full run beside it, to measure the choice | 3, 11, RTAI `tests/test_map.mjs` (a median of 5 of 68 scenarios) | M | minutes saved against faults missed / nobody compares with the full run |

### Wave 4: several hands and Athena

| # | What | Built on | Size | Helped / useless when |
|---|---|---|---|---|
| **13** | **Goals out, results in.** `next` as a list of goals with done-when that Athena takes; `report` takes goal, run, branch and commit back | `next.ts`, `writes.ts` | M | goals typed twice: none / two plans that differ |
| **14** | **Facts of a branch.** Checks and records from a registered worktree, marked as of that branch until it is merged; after the merge a list of what was proven only before it | `places.ts`, `recordShape.ts` | L | proof wrongly carried over a merge / ancestry taken for same behaviour |
| **15** | **Who works on what, and who needs what.** Advisory and ending by itself: paths, tables, interfaces; and requests between runs with an answer time | RTAI `merge/clash.mjs` | M | surprise conflicts, minutes until a request is seen / stale claims |
| **16** | **A decision followed to its effect.** Decided, what should change to be seen, built in which commit, seen by whom. "Re-check when" becomes a condition Poof watches | `writes.ts`, inbox | M | decisions built and never looked at / a click in the inbox taken for proof |

### Wave 5: playing, seeing, hearing

| # | What | Built on | Size | Helped / useless when |
|---|---|---|---|---|
| **17** | **What exactly was seen** (`pof.observation/1`): it exists, it ran, it came to the situation, nothing covered it, somebody recognised it without being told, the owner approved it. Staged and natural apart, with "of how many" | `recordShape.ts`, studies | M | claims of looks without a look / a drawn sprite counted as understood |
| **18** | **Looks over time.** Named moments at the scale of play, kept for each version; a second model compares blind and says what is worse; pixels only say where to look | `assetMedia.ts`, kit 5 | M | regressions caught before the owner / difference taken for quality |
| **19** | **Sound over time.** Asked for, played, dropped, loudness, masking, spoken words read back; listening verdict apart | `mediaFacts.ts`, `scripts/voice/readback.py` | M | missing cues found by a run / taste read from a waveform |
| **20** | **Experiments that hold.** Same seeds, bot version and what the bot really did, control, noise, fresh seeds at the end; for balance and for speed | `studies/balance`, `engine-core/src/sweep.ts` | M | conclusions that stand on fresh seeds / tuned to a bot that does not play |
| **21** | **Replays and incidents.** Tape, seed, build, first divergence, shortest case that shows it; old tapes are marked when the game changed under them | RTAI `fuzz/fuzz.mjs` | M | time from fault to repeat / an old tape taken as control |
| **22** | **The owner's ten minutes.** One page after a night: what to play (one command), what to look at and hear, what needs a decision; each answer becomes a decision or a goal | Hall, RTAI `night/` page | M | features on by default that nobody played: none / a report too long to read |

### Wave 6: keeping it healthy

| # | What | Built on | Size | Helped / useless when |
|---|---|---|---|---|
| **23** | **Assets from need to use**: spec, scale at play, source, licence against an allowed list, where it is used, seen in the game | `asset-needs` (today for `bp` alone) | M | shipped files without a source / a second catalogue by hand |
| **24** | **Evidence that survives cleaning, and nothing else.** Before a run is closed: what is cited stays, small; the rest goes | `runs/game-runs.mjs`, 5 | S | broken references, GB for each game (RTAI had 3.6 for each worktree) / everything is kept |
| **25** | **What a goal cost**: time, tokens, tries, waiting; for each kind of work and model | `perf/agent-cost.mjs`, `cli_spend` | S | better choice of model and size of goals / used as a target |

## 4. Order

**First 1, 2, 5** (its six nearly finished tools), then **8 and 6**, because the new game starts this week and each of them costs least before there is a
game. Then 7, 3, 4, 9, 13. Wave 3's map (10) waits until the new game has code to map.

**The test of wave 1 and 2:** in the new game one agent builds a small feature, another run checks it, Athena merges it, and a fresh agent asks Poof what is
uncertain. Then an input is changed while the old passing file stays. Poof has to withdraw the proof and say why.

## 5. Not to build

A second Athena (queue, worktrees, merging, sharing the computer). An engine bridge or a general simulator. One score for beauty or fun. A vector
store of all journals. A fixed scheme every game has to fill in. Twenty new tools: extend those there are; about six are new above.

## 6. Where the two views differ

| | Astra | Claude | Here |
|---|---|---|---|
| Tools of RTAI | the game owns them; Poof publishes the contracts and one example | ship them, or every game builds them again | shipped as a kit the agent runs, contracts first (5, 6) |
| Queue for a busy computer | Poof shows estimates | leave it to Athena, which has it since 31 December | left out; duration comes with 12 |
| Goals to and from Athena | only as a border | the shortest way from an idea to a run | 13 |

## 7. The owner's answers (2026-12-31), and what is still open

1. **A decision made in Athena counts as the owner's click here.** Athena has to show that it came from the owner, not from an agent of hers. Until
   that way is built (with 13 and 16), a click on a Poof page stays the only one.
2. **Who checks:** another run is enough for what can be measured, another model for looks and sound, the owner for taste. The second check of an agent's work is
   Astra's, since Claude builds.

Open: may Poof read Athena's worktrees as passing views of the same game (14)? May technical lessons pass to the next game by themselves, and creative ones only
on the owner's word (8 starts that way)? The kit writes check files into the game's `build/evidence/` because the agent runs it, not Poof, so "a game's folder is only
read" stands as written.
