# GTAI: Uprising: design truth

This folder holds the **versioned design truth** for game `gtai` (see
[`docs/architecture/game-workspaces.md`](../../docs/architecture/game-workspaces.md)). GTAI: Uprising is a
top-down open-city crime sandbox in the GTA 2 mould. A rogue factory robot takes hitman contracts from
underground robot bosses, steals and drives vehicles, causes mayhem and answers to police wanted heat.
The target is about 5 hours of play, shipped on Steam.

The SQLite DB (`~/.pof/pof.db`) is a working copy. The files here are the record. When the DB is lost,
it is re-seeded from these files idempotently.

| File | What it holds | Written by |
|------|---------------|------------|
| `pitch.md` | Baseline direction: the owner's fusion of the `gtai-uprising-pitch` contest (A/2 spine, D/2 madness, B/3 and D/1 voice) | the contest verdict + owner notes |
| `STATE.md` | Retired 2026-12-14: a pointer to where the state is read now (the Floor Plan, the game repo's `tools/where/where.mjs`); the hand-kept text of 2026-11-01..12 is `history/STATE-2026-11-12.md` | never |
| `sessions/<date>-<day\|night>.md` | One record per `/gta` session: the plan (written before the work), then what was done, the evidence and the next steps | per session |
| `pof-gaps.md` | The PoF gaps the game found, one row each with its state | when a gap is found or moves |
| `art-direction/` | Three 2D/2.5D art directions with design stances, 9 gameplay concepts and 3 Rivet concepts (`index.html` compares them); `LEONARDO-PROMPTS.md` holds the prompts plus camera-pitch tests | concept round, 2026-11-01 |
| `spike/` | Overnight engine spike: UE 5.8 vs Godot 4 vs Unity 6 on one pistol-duel MVP (`PLAN.md`, `spike.mjs`) | engine decision |
| `canon.json` | Accepted canon rules, profile `gtai` | the pitch intake, on operator accept |
| `entities.json` | Accepted starter entities (ids prefixed `gtai-`, authored provenance) | the pitch intake, on operator accept |
| campaign storygraph (later) | The mission and decision graph (`pof.storygraph/1`) | the story-decision-graph work stream |

Nothing is written here without an operator decision. The intake proposes rules and entities, and only
an accept writes them.

What Poof knows about the game (its folder, voices, art rounds, nights, combat tables) is set in
`src/lib/games/gtai.ts`. The engine is Godot 4.7.2 since 2026-11-02, in the game's own repo.

To continue the campaign in a new session, run **`/gta`** (`.claude/skills/gta/SKILL.md`). It reads where the game stands (the game repo's `tools/where/where.mjs`, the Floor Plan, the last night's `VERDICT.md`), agrees the day's or night's plan with the owner, and writes the session record (`sessions/`) and the PoF gaps (`pof-gaps.md`).
