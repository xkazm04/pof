# GTAI night: scoreboard

Generated 11/11/2026, 9:43:06 AM from C:\Users\kazda\kiro\gtai-n15\night.json. Total CLI cost $243.91.

| lane | iterations | cost (API key) | last | report | evidence |
|---|---|---|---|---|---|
| hero | 25 | $70.52 ($0.00) | REPORT exit 0 | [REPORT.md](file:///C:/Users/kazda/kiro/gtai-wt/n15-hero/REPORT.md) | [evidence/](file:///C:/Users/kazda/kiro/gtai-wt/n15-hero/evidence) |
| combat | 17 | $81.63 ($0.00) | REPORT exit 0 | [REPORT.md](file:///C:/Users/kazda/kiro/gtai-wt/n15-combat/REPORT.md) | [evidence/](file:///C:/Users/kazda/kiro/gtai-wt/n15-combat/evidence) |
| tools | 16 | $91.76 ($0.00) | REPORT exit 0 | [REPORT.md](file:///C:/Users/kazda/kiro/gtai-wt/n15-tools/REPORT.md) | [evidence/](file:///C:/Users/kazda/kiro/gtai-wt/n15-tools/evidence) |

## hero

cwd `C:\Users\kazda\kiro\gtai-wt\n15-hero`

Last journal line: NEXT (morning / next night): first wire the Tonnage walk16 cells already delivered (REPORT Next steps 1), then the rest of REPORT Next steps 2-5 in order. Lesson: grep the replies file for `DELIVERED` and for my REQUEST line numbers every session, not only the headers newer than the last read.

```
21d020238 n15 hero: REPORT corrected (Tonnage walk16 cells were delivered 06:01, not taken), JOURNAL it25
53f03658d n15 hero: JOURNAL it24 (stabilize check, no change)
48fadb3c1 n15 hero: REPORT final (07:35), JOURNAL it17
736dbfcb9 n15 hero (planted feet): Dent's sprint in all 8 octants at 32 px/m, worst hold 5.3 px (level 4 on the worst-hold bar)
6e37d0337 n15 hero: gate PASS on 5f9b18955 (JOURNAL, REPORT)
5a8b999c1 n15 hero: JOURNAL it16 NEXT
aca68fbfe n15 hero (planted feet): leg-3 holds were Rivet after the form expired; Dent planted feet 3, Kerf stays 2
e3afb8e04 n15 hero: Dent and Kerf sprints measured at 32 px/m (hold ride), LEVEL/REPORT/JOURNAL it16 (reload strips x1.5)
5f9b18955 n15 hero item 3: Rivet's p55 gatling reload strip (+ drawn left) at x1.5; p55 reload test
52ee59254 n15 hero item 3: Rivet's p55 plasma rifle reload strip (+ drawn left) at x1.5 (RivetRes.X15)
```

## combat

cwd `C:\Users\kazda\kiro\gtai-wt\n15-combat`

Last journal line: lane next steps in REPORT "Next steps".

```
4df42554a n15 combat: REPORT adds what blocked and for how long; JOURNAL iteration 17
3c527f55b n15 combat: JOURNAL iteration 16 re-check (no code, gate PASS holds)
7c84042c3 n15 combat: REPORT final (session 9), JOURNAL session 9 and NEXT
d8f32ba3d n15 combat: JOURNAL session 8 end, REPORT stamp
f5e71d246 n15 combat: perf bisect: the horde's worst-frame gap is inside its own A/A (no cost of tonight's work)
28cb75651 n15 combat: DEFECTS: the plasma sword's left strike size judged (~6 %, the crouch), kept
a9f73e91f n15 combat: JOURNAL and REPORT (session 8 end: next steps written out, NEXT)
ecc2610b0 n15 combat: JOURNAL/REPORT: the session-8 gate's start time from the clock (05:43)
b6e0bb71d n15 combat: perf fight_gate on the code of 61a2d3baa (WASH, horde worst +0.4 ms), burst-push 32 px/m pair
346aabd9e n15 combat: REPORT merge notes (files shared with hero and tools)
```

## tools

cwd `C:\Users\kazda\kiro\gtai-wt\n15-tools`

Last journal line: `evidence/merge/resolve_hero_x_combat.py` (REPORT "Merge notes").

```
e4aef0176 n15 tools: REPORT re-check at iteration 16 (tips moved by JOURNAL only); JOURNAL session 10
c01560e09 n15 tools: JOURNAL session 9 (stabilize check, no change)
ba8e0568d n15 tools: REPORT final (gate PASS on 8f8a3dd1b, merge preview on final tips); JOURNAL session 8
3dcd56d3d n15 tools: README lookup rows for merge-clash, flag-routes, the dev flag index
795a43f45 n15 tools: JOURNAL cites on REPORT
4daba203a n15 tools: JOURNAL final gate started detached on 8f8a3dd1b
8f8a3dd1b n15 tools: REPORT mutate score; NEXT amended (final gate first)
d857fb845 n15 tools: JOURNAL + evidence mutate cast_flags.gd 60 % -> 100 %
ba8436000 n15 tools: test_cast_flags applies every other before (mutate on cast_flags.gd: 4 of 10 survived as untested flags)
fd503126c n15 tools: JOURNAL NEXT (end of session 7)
```
