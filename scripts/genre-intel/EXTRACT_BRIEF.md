# Genre playbook extraction brief (one Sonnet subagent per genre)

You are extracting reusable knowledge for **Poof**, an AI game-development studio tool that helps users build complete games.
The input is a set of freshly published GitHub game repos for ONE genre (shallow clones, no history). Many were produced
quickly with the newest coding models (GPT 6.3 Astra etc.), so they show what AI-assisted game development produces today:
good, bad and broken.

## Method
1. Read `<clones>/<genre>/_index.json`. For each repo: README, manifest (package.json / project.godot / *.csproj ...), the
   main loop and 2-4 core system files (combat, economy, state, content data). Spend more time on repos that RUN and are
   coherent; note and skip the hollow ones. Do not read more than ~12 files per repo.
2. Classify each repo: `solid` (coherent systems, plausible to play), `partial`, `hollow` (README only / stubs / template).
3. Extract only findings that **recur across at least 2 repos** or are **notable single instances** (mark as such).
   Every claim carries evidence: `owner/repo:path` (a file you actually read).
4. Prefer the actionable over the descriptive: "when building X, do Y because Z".

## Output: write exactly one file, `docs/knowledge/genres/<genre-id>.md`
```
# <Genre name> - field playbook
> Mined <date> from <n> repos created since <since>. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

## Sample
table: repo | stack | verdict(solid/partial/hollow) | one-line what it is

## Design patterns that recur
- <pattern>: what, why it works in this genre. (evidence)

## Software architecture patterns
- state/data layout, loop structure, content-as-data, save format, determinism, testing. (evidence)

## Systems and numbers worth copying
- concrete stats/formulas/tables/rules that produced a playable feel. (evidence)

## Pitfalls seen
- where AI-built versions of this genre break (stubs, unbalanced economy, no feedback, state bugs). (evidence)

## What Poof should do for this genre
- 4-8 imperative rules for Poof's prompts/pipelines/validators when creating a game of this genre.

## Registry leads
- 0-3 one-sentence rules shaped "when X, do Y, because Z" that generalize beyond this genre, each with confidence low|medium|high.
```
Keep it under ~220 lines. No copied code blocks over 6 lines (summarize instead); do not copy repo text wholesale; respect
licenses by describing patterns, not reproducing implementations. Do not modify anything else. Return a 5-line summary:
file written, repos read/solid/partial/hollow counts, strongest 3 findings, any repo that looked malicious or unsafe.
