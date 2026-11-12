# GTAI night: scoreboard

Generated 11/12/2026, 1:09:25 AM from C:\Users\kazda\kiro\gtai-n17\night.json. Total CLI cost $98.47.

| lane | iterations | cost (API key) | last | report | evidence |
|---|---|---|---|---|---|
| npc-react | 7 | $47.30 ($0.00) | BUILD exit 1 | [REPORT.md](file:///C:/Users/kazda/kiro/gtai-wt/n17-npc-react/REPORT.md) | [evidence/](file:///C:/Users/kazda/kiro/gtai-wt/n17-npc-react/evidence) |
| rivet-strike | 17 | $51.17 ($0.00) | BUILD exit 1 | [REPORT.md](file:///C:/Users/kazda/kiro/gtai-wt/n17-rivet-strike/REPORT.md) | [evidence/](file:///C:/Users/kazda/kiro/gtai-wt/n17-rivet-strike/evidence) |

## npc-react

cwd `C:\Users\kazda\kiro\gtai-wt\n17-npc-react`

Last journal line: NEXT (iteration 8): (1) read the gate on ed85bb261 (build/m/gate_ed85.log; if it did not finish, re-run `node tools/gate/run.mjs --rev=HEAD --reels`). (2) Re-film the class-cell pair deleted by mistake: `kill:katana --victim=cop/head_helmet --ppm=64 -- --sig-dir=90 --sig-wound` vs the same `-- ... --hit-class=off`, stills t64-90 -> masters d5_katana_heavy_riot_ab_64ppm_d90_t64-90 (+ a 32 px/m row). (3) 32 px/m pair for DEFECTS 23 (fs32 vs ff32 before) and a SWAT/ped pair for the fall fit (ped/head_punk was the worst: 1.24 mid-fall; the lab ped walks as a cop body, so judge the fall rows against the hit cell). (4) Item 7 loop: `film.mjs arena` and `film.mjs city` at 32 px/m, a per-tick corpse drift per death (build/m/drift2.py), list defects in DEFECTS. (5) DEFECTS 19: wire the asset lane's column-0 mid-fall front cells when they land (REQUEST 00:20; pack into row 1 col 0 of each *_between_fall.png, then `street_fall_size.py --check`). (6) p55: SWAT/patrol/riot p55 jab/heavy/shock delivered (it458/it467 reply): wire p55 class grids with their own FILL keys. (7) REPORT: freeze at 07:30, Calls list is in REPORT.md (12 items + 8a/8b).

```
ed85bb261 n17 npc-react: a dying street person keeps his ground shadow while his card still stands (hit cell, fall rows), none once he lies (film fs64 64 px/m d90: dark px round the feet t64 1322 -> 1956, t68 1628 -> 2004; lying unchanged)
cb173240c n17 npc-react: a falling street person's buckle and mid-fall draw at the walk's size (the fall grids stood 1.03-1.24 x on the mid-fall row: film ff64_cop_head_cap t68-70 cap 33-34 -> 30-31 px, hit cell t67 28)
75dc0cc96 n17 npc-react: the hat, elder and shopper draw a shock cell on a living shock hit (assets it463; their stun was the shoved walk): all ten peds and the thug now
e6b0389be n17 npc-react: a death's drawn cells stand on the walk's contact shadow until the figure lies (film sh_head_swat 64 px/m d90: the shadow band under the boots 32 px wide at t173, 3 px from the kill tick t174 before, 32 px through t180 after)
f57558c49 n17 npc-react: JOURNAL (gate PASS on 195ec32ad, city film, NEXT)
b80e1fc6d n17 npc-react: JOURNAL, DEFECTS, REPORT draft, decisions own-cells-fit (iteration 6)
195ec32ad n17 npc-react: the nail pin and claw throw deaths open at the walk's size (film o_gloria t63 -> t64: the cap ~30 -> ~36 px; o_claw_shock t126 -> t127 ~1.1 x)
0736a54f7 n17 npc-react: the baton overload death opens at the walk's size (its three standing rows stood 1.09-1.32 x by figure area; one k per kind so the jolt does not pump)
db7bb404d n17 npc-react: the SWAT's own-cell deaths draw his helmet and vest blue-grey like his walk (they were grey-violet: hue ~265 vs ~216, 7-18 % of the figure)
7a362d1d4 n17 npc-react: seven street kinds draw a shock cell on a living shock hit, and the hat, elder and shopper draw their jab and heavy (assets it458; their wounds were the shoved walk)
```

## rivet-strike

cwd `C:\Users\kazda\kiro\gtai-wt\n17-rivet-strike`

Last journal line: - Session 4 ends 00:50. NEXT stands as written above (items renumbered: (1) gates are green on 03b46390d, reels green on 690bfa2a6, so start at (3)).

```
56a98d171 n17 rivet-strike: JOURNAL reels green on 690bfa2a6, camera-chapter read note, session 4 end
690bfa2a6 n17 rivet-strike: REPORT Calls (diag v2 redraws, #19 back-blast, #20 walk-line seat), JOURNAL mutate survivor read
3d5a4ba45 n17 rivet-strike: JOURNAL session 4 (DEFECTS #20, tool, mutate, gates on 03b46390d, NEXT), REPORT, evidence index
03b46390d n17 rivet-strike: test RivetCellFeet seats a strip that lists only its camera cell (p55 katana; mutate survivor :61)
8925dbbaf n17 rivet-strike: tools/art/rivet_boot_line.py (Rivet's boot line per tick in a film, against his ground point: the DEFECTS #20 measure)
68193fd42 n17 rivet-strike item 3: the baton, chainsaw and left-facing wind-up / strike cells stand on their walk's boot line (DEFECTS #20)
991c71bd4 n17 rivet-strike item 3: the plasma sword's side wind-up stands on its walk's boot line (DEFECTS #20)
a3e1b1299 n17 rivet-strike: DEFECTS #11b closed on all guns, #19; decision gun-diag tall; JOURNAL session 4, REPORT, gates on 9cefa9505
9cefa9505 n17 rivet-strike item 4: the drawn diagonal fire cells of all eight guns at p55 (the boss pitch)
fc0fa83ad n17 rivet-strike item 4: the drawn diagonal fire cells of the other six p70 guns (plasma rifle, gatling, hand cannon, gloria, electro gun, rocket launcher); the asset lane's TALL cuts
```
