# Floor Plan: what the rooms and the open rooms show

The shell stays as it is. This changes only what sits inside a room and inside an open room.

## The rule

- **Room at rest:** one large number (how far), one graphic, and one line of words naming what is most in the way: a
  failing check, a late milestone, or how many recent runs missed the target.
- **Open room:** first a **pulse band** Poof works out for itself:
  - decisions: settled, drafted, open;
  - problems: how many, how many blocked, the oldest one's age, how many are yours;
  - evidence: how old the newest check is ("stale" past 14 days, "none measured yet" when there is none);
  - changes: a bar per day for 14 days, plus the newest change.

  Then the room's graphic grows into its detail, and the rest of the view follows in two columns. The side column
  opens with **what the agent needs from you**: each question says what its answer unlocks and links to its decision.

## Who writes what

**Poof works out:** the pulse band, the Ship milestone line (from `meta.milestones` and `launchAt`), every trend verdict
(newest value, age, target, recent misses, direction) and every count.

**The agent writes:** the view blocks, which gain:
- `trend`: dated points with a target;
- `asks`: a question, what the answer unlocks, and the decision it belongs to;
- `progress`: `parts` (one per act), `was`/`wasOn` (scope drift) and `verb`;
- `tally`: each group's final size, notes on entries, and up to 24 groups.

All of it is additive, so stored views still parse. `STATUS_GUIDE` gives each area's content and tells the agent not to
restate what Poof works out.

## Per area

| Area | Room at rest | Open room |
|---|---|---|
| Vision | share built; scope bar cut per act; drift ("scope ▲ from ~274") | parts table, asks that sharpen the estimate, pitch |
| Play | the core loop | loop notes, quests playtested per act, accepted overnight calls |
| World and story | a tile per act that has designed quests (built/designed, ~final size) | act cards: one opens into its quests (state, beats, minutes, playtest) |
| Systems | "11/16 ready", meter, "failing: Bosses" | checklist by what is left, unit-test trend |
| Look and sound | palette early, then voice lines recorded vs planned | lines per character, palette, images |
| Engine and tech | frame rate vs its 60 fps floor, "12 of the last 20 missed" | 1 % low and p99 charts with failed runs marked, checklist, asks |
| Ship and production | milestones done, a line with today on it, "next: … in 46 days" (late says late) | dated milestones, open-problems trend, Steam checklist |
| Rights | provenance coverage vs 100 %, or the rights checklist | coverage per month, files by tool, checklist |

## At depth

The synthetic projection (8 months in: 43 quests in 7 acts, 23 problems open of 168, 230 check runs) still fits one
screen. These problems show without hunting:
- a crash open for 9 months;
- a dip in provenance coverage in June;
- 1 % lows under the floor in 12 of the last 20 runs;
- two bosses that fail the bot envelope;
- 11 quests not built with acts 3-4 due in 46 days.

## See it

- Live: `http://localhost:3012/layout?v=cockpit`, game RTAI: Uprising.
- `&views=preview`: the views the agent would write under the new guide, built from the game's real facts. They
  apply in the page only and are never stored.
- `&fixture=deep`: the synthetic projection. A banner marks it and clicks are off.
- Both flags live in `floorplan/dev/` and load only when `NODE_ENV !== 'production'`.
