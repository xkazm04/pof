---
name: research
description: "Use when the user shares a YouTube/article URL or raw text about Claude/AI game-dev automation, MCP/Unreal tooling, agent harnesses, or a dev-tool showcase and wants ideas PoF can adopt: for the Floor Plan, the tools an agent uses, or the knowledge it reads. Triggers: '/research <url>', 'can we use this for PoF', 'research this video/technique', 'any ideas from this'."
version: 2.0
---

# Research: mine an outside source for improvements

Turn a source (a video, an article, raw notes) into **concrete improvements grounded in this repo**. Two questions decide what a finding is worth:

- Does the **owner** see or decide something better on the Floor Plan?
- Does an **agent** that works on a game get something right the first time that it gets wrong today?

**What Poof is limits what fits.** Poof reads a game, takes what agents report, shows it, and asks the owner
(`docs/architecture/floor-first-scope.md`). It drives no engine, makes no assets and grades no steps. A finding about making things is a **tool or
a page of knowledge for the agent**, never a route or a page in `src/`.

**Never propose against the whole codebase from scratch.** `docs/README.md` and the impact-map lead to the few files that an idea touches; one
targeted search confirms the gap. The notes of earlier runs stop you from proposing again what was taken, declined or shipped.

Not for: research with no PoF angle (use `deep-research`), or a feature that is already decided (build it).

## What a run keeps

| What | Where |
|---|---|
| Research notes | `C:/Users/kazda/Documents/Obsidian/pof/` (`Research/`, `Lessons/`, `Patterns/`, `Index.md`): one note per run and the learning loop. Outside the repo, so never in git. |
| Impact-map | `docs/research/impact-map.md`: subsystem, anchors, what lands there, what it already has, known gaps. **Most of it was written for the app before 2026-12-23**, when the catalog pipelines, the harness, the module shell, the asset routes and the Unreal bridge went. Check that an anchor exists before you use it, and correct the entry you touch. |
| Commits | git, prefix `research:` |

## Buckets, homes, effort

| Bucket | A finding of this kind lands in |
|---|---|
| **A. What an agent is told and can call** | `tools/pof-mcp/src/tools/` (the guide text is `STATUS_GUIDE` in `status.ts`), `plugins/poof/`, the skills in `.claude/skills/`, `docs/agents/` |
| **B. What the owner sees and decides** | the Floor Plan and the Hall (`src/lib/floor`, `src/components/floor`), the facts behind them (`src/lib/game-status`), the Studio and the council, thoughts (`src/lib/dispatch`), `/voice`, `/art`, `/story`, `/sim` |
| **C. An agent's tools for engines and assets** | `scripts/visual-gen/`, `scripts/showcase-build/`, `scripts/codex/`, `ue/PoFToolset/`; listed in `docs/agents/asset-tools.md` |
| **D. Knowledge** | `docs/knowledge/ue5/<area>.md`, traps in `pitfalls.md`; genres in `docs/knowledge/genres/`, mechanics in `docs/knowledge/mechanics/`, craft review in `docs/knowledge/craft/`, combat laws in `docs/knowledge/arpg-laws.md` |
| **E. The Standard** | the browser engine, the contracts, framework packs (`standard/`), and proof: what evidence a claim needs |

Effort: `S` (about 30 lines or less), `M` (one file or feature), `L` (several files), `XL` (a new subsystem). It decides the action in phase 7.

**Two kinds of source.** A *tool or demo* gives changes to code and features. A *talk on how to do something well* (lighting, combat feel, optimising, design
trade-offs) gives knowledge, and little of it: one or two rules from a short talk is a good run. Give each rule the home that fits its shape:

- a **design principle** ("telegraph or track, never neither") goes to the genre or mechanic card, or the craft page that a reviewer reads;
- a **mechanic with a lifecycle** goes to a mechanic card, with its numbers;
- a **list** is not the finding: write down the structure behind it (symmetry, slot counts, coverage);
- an **engine trap** goes to `docs/knowledge/ue5/pitfalls.md`: symptom, cause, fix, and how it was proved;
- a rule for **every game, not only here**, is a lead for the ai-registry: name it in the summary; its own intake decides.

**Prove that somebody reads the home before you put something there.** A page is read when an index, a guide or a skill sends a session to it. A list that
reaches nobody looks the same from inside as one that reaches everybody (2026-08-31: 13 entries in a store that nothing imported). Add the row to the
folder's `README.md` in the same change.

## Procedure

### 0. Bootstrap
Make sure that the Obsidian folders exist (`Patterns/user-preferences.md` and `Patterns/descoped-reopenable.md` too). Create only what is missing.

### 1. Load memory
1. `docs/README.md`, then the impact-map entries near the subject.
2. `Patterns/user-preferences.md`, `Patterns/descoped-reopenable.md` and the three newest `Lessons/`.
3. **Search `Research/` for the same QUESTION, not only the same link**: the tool, the model, the technique. Another source may carry the same claim, and an earlier run
   may have paid to check it. A hit does not stop the run; it tells you which half is settled.

### 2. Read the source
- **YouTube:**
  ```bash
  WORK="$TEMP/pof-research"; mkdir -p "$WORK"
  yt-dlp --skip-download -O "%(id)s :: %(title)s :: %(duration_string)s :: %(channel)s" "<url>"
  yt-dlp --skip-download --write-auto-subs --write-subs --sub-langs "en.*" --sub-format vtt --output "$WORK/%(id)s.%(ext)s" "<url>"
  python .claude/skills/research/scripts/clean_vtt.py "$WORK/<id>.en.vtt"   # writes <id>.clean.txt
  ```
  When yt-dlp hangs, it is usually throttled: use `timeout`, try once more, or wait. The title also comes from
  `https://www.youtube.com/oembed?url=<url>&format=json`; the last resort for the text is `python .claude/skills/research/scripts/fetch_transcript.py <id>`.
  Delete `"$WORK"/<id>.*` as soon as the text is read. Never sweep the folder: another run may be using it.
- **Article:** `WebFetch`, the body only. **Raw text:** as it is.
- **A topic without a link:** 2 to 4 searches, then read the 1 or 2 most substantial results. Papers and vendor documentation before lists and blog posts.
- **Several videos of one kind** share one run: one table grouped by video, one gate, one commit. A rule that two talks repeat becomes one entry, and is worth more.
- No transcript, under 300 words, or nothing substantial found: say that it is too thin, and stop.

### 3. Extract candidates (no web, no deep reading)
5 to 15, each with a title (an imperative), a summary, a source anchor (a short quote or `[HH:MM:SS]`), bucket and home, effort, and **who gets what**: one line on what the
owner or the agent has afterwards. "Nobody yet" is an honest answer and usually ends the candidate. Drop only what has no place to attach here.

One exception to "no reading": when a candidate claims something **measurable about files that exist here** ("generated meshes have the wrong
size"), measure it now, before the gate. A measured premise is a candidate; an unmeasured one is a guess that you ask the user to rank.

### 4. The gate
Show the table and what this kind of source usually yields; mark anything from `descoped-reopenable` with "reconsider?". Ask: **"Which should I look into, and build if real?
(numbers / all / none / ask)"**. Only what is picked goes further. In an unattended run pick the few best yourself, and say which and why.

### 5. Verify what was picked
1. **The web, bounded:** 3 calls for a source with one subject, 2 per candidate for a news roundup. The source's own claims about releases, licences and availability are the first
   thing to check (2026-09-07: "already released" was a page that said "code coming soon").
2. **Find the place, then read it:** the document of the part, one search, the anchor file for the exact `file:line`.
   - **Read the neighbours of the gap.** "Feature X is missing" points away from the half that exists, and the real defect often sits there (2026-08-14: a
     request for metallic bakes led to finding that every bake exported untextured meshes).
   - **When the lesson is already written down, check that the code obeys it.** A knowledge entry and the script it is about drift apart without a red test.
3. **Drop what turns out to exist already**, and say so.
4. **Security:** a finding that touches a route that writes, the owner's page token, an MCP server or a hidden Claude run (they start with
   `--dangerously-skip-permissions`) gets its guard checked, even when the source never mentions it (`docs/architecture/runtime-patterns.md`).

### 6. Present
What survived, with evidence at `file:line`, the action and its effort, who gets what, and what ships together. Name the picks that turned out to exist already.

### 7. Act by effort
- **S or M, here:** a failing test first, then the change, then one `research:` commit per finding. Run the affected tests, `npm run typecheck` and eslint on the changed files; `npm run validate`
  for anything larger. `tools/pof-mcp` and `plugins/poof` have their own gate: `npm run check:agents`. Change the part's document in the same commit.
- **L:** build the core slice, and write down the rest.
- **XL:** a specification under `docs/research/`, linked from the impact-map. Do not half-build a subsystem.
- **Blocked** (needs something outside this repo, or not installed): a line in the impact-map and an entry in `descoped-reopenable` with what would reopen it. That is not a decline.

**Before you call it done:**

- **A better output is proved by comparing outputs**, not by a green test: the same input with the feature off and on, and the difference in the file itself, its size and its direction. A
  script once printed its success marker and had changed 0 of 30,967 normals.
- **Fixtures come from captured output.** A guard tested on invented data never fires on the real one.
- **A pure function is checked against an answer that a person wrote before you**: a table, a preset, a documented constant. Where there is none, say that only
  your own cases support it.
- **Count the consumers.** For each thing you added, find the file outside the tests that uses it. None means that nothing can reach it: wire it, or say so.
- **Then check the call.** An optional argument with a default can leave a whole table unused in the only path that runs. Print the output of one real run.
- **A test that passes before you wrote the entry tests the page, not your entry.** Look for something that only yours can satisfy.

### 8. Write it down
- `Research/{YYYY-MM-DD}-{slug}.md` in Obsidian: source, buckets, counts, commits, what was fetched, and each idea with accept or decline and the reason.
- The impact-map: the entry you touched, a catch as "already has", a blocked finding as a gap. Keep entries thin.

### 9. Learn
Ask the user once why the declined ones were skipped, and write `Lessons/{YYYY-MM-DD}.md`. A reason seen three times is a proposal for `Patterns/user-preferences.md`.

### 10. Close
Print the source, the counts, the catches, the files and the commits. Commit with a **pathspec**: `git commit --only -m "research: ..." -- <your paths>`. Several sessions share this checkout and its index, so a
narrow `git add` does not bound a commit. End with `git grep <symbol> HEAD -- <path>` for each finding: a green test proves the working tree, never the commit.

## Common mistakes

- Scanning the whole codebase. If the map is thin somewhere, look once and add to it.
- Proposing what exists. Eight catches and two real gaps is a good run.
- Padding to a number.
- Building into `src/` what an agent should do with its own tools.
- Sending a finding to a page that nobody is sent to.
- Building an XL finding in one run.

## Skill reflection

When the work is done, reflect once, without asking the user. Most runs produce nothing here, and an empty reflection is a valid result.

- **What the next session in this repo needs** goes to the memory block this prompt carries, else to `.personas/memory-outbox.jsonl`.
- **What would improve this skill anywhere** goes to `LESSONS.md` beside this file: `## <version used> - <YYYY-MM-DD> - <project>` and bullets. Raise `version:` only together with an edit
  that applies the lesson (minor for a step, major for a redesign), in a commit of its own with only this skill's files: `skill(research): v<new> - <reason>`.
- A `research` skill in `~/.claude/skills/` belongs to another project and has the same name. Do not copy this one over it.
