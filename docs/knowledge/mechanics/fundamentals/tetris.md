# Tetris (1984, Alexey Pajitnov; NES 1989 Nintendo/Bullet-Proof; Guideline era 2001+)
> Deep pass 2026-12-18. "Tetris" is a family: this file uses the original design plus NES (the speed/score canon), Game Boy, and the Tetris Guideline (modern rules). Numbers are per-version and labelled. (recall) marks unverified memory.

## Core loop and session shape
- Seven tetrominoes (I, J, L, O, S, T, Z) fall into a 10-wide playfield; fill a row to clear it; speed rises with cleared lines; the game ends when the stack blocks new pieces ("top out") ([Wikipedia](https://en.wikipedia.org/wiki/Tetris)).
- Guideline playfield 10 x 20 visible plus a 20-cell buffer; pieces spawn on rows 21-22, flat side down, and start falling immediately ([Tetris Guideline](https://tetris.wiki/Tetris_Guideline)). Game Boy playfield is 10 x 18, no hold or hard drop ([Game Boy](https://tetris.wiki/Tetris_(Game_Boy))).
- Session shape is open-ended survival: it cannot be won, only ended (a 1992 thesis argued indefinite play is impossible and a 1997 estimate caps a run at about 70,000 tetrominoes, per [Wikipedia](https://en.wikipedia.org/wiki/Tetris)). Modes add endings: Game Boy A-Type endless (start level 0-9), B-Type 25 lines with 0-5 garbage height (2 garbage rows per height step) ([Game Boy](https://tetris.wiki/Tetris_(Game_Boy))); Guideline Marathon fixed-goal 10 lines per level, level cap 15 (150 lines) unless endless ([Marathon](https://tetris.wiki/Marathon)).
- The first version had no scoring and no levels; the elimination rule exists to "free room for play" (Pajitnov) ([TIME](https://time.com/2837390/tetris-at-30-pajitnov-interview/), [Wikipedia](https://en.wikipedia.org/wiki/Tetris)).

## Abilities and player possibilities
- Verbs: shift left/right (with DAS auto-repeat), rotate, soft drop (non-locking), hard drop (locks immediately), plus Guideline hold ([Guideline](https://tetris.wiki/Tetris_Guideline)).
- Hold: one stored piece; swap allowed once until the current piece locks; debuted in The New Tetris for Square mode and was controversial as making the game too easy; TGM3 added it under the Guideline push ([Hold piece](https://tetris.wiki/Hold_piece)).
- Ghost piece previews the landing spot; lock delay 0.5 s with move reset limited to 15 moves/rotations in modern games (earlier "Infinity" had no reset limit; step reset only resets on a downward step) ([Guideline](https://tetris.wiki/Tetris_Guideline), [Lock delay](https://tetris.wiki/Lock_delay)).
- Super Rotation System: four states per piece; if basic rotation is blocked, up to five offset tests (e.g. J/L/S/T/Z 0->R: (0,0), (-1,0), (-1,+1), (0,-2), (-1,-2)); the O piece does not kick; I has its own table ([SRS](https://tetris.wiki/Super_Rotation_System)). Kicks enable T-spins.
- T-spin: last move is a rotation and at least 3 of the 4 corners around the T center are filled (walls and floor count); proper needs both front corners; mini needs one front plus both back ([T-Spin](https://tetris.wiki/T-Spin)).
- Execution skill tier: DAS and charging DAS during line-clear delays; fast DAS (at least 20 Hz) is used in TGM and other modern titles, slow DAS in NES and Game Boy ([DAS](https://tetris.wiki/Delayed_Auto_Shift)).
- Mastery ceiling: stacking strategy, perfect clears, T-spin setups, and in competitive modes garbage management (below). Optimal play is NP-complete (2003 MIT result, per [Wikipedia](https://en.wikipedia.org/wiki/Tetris)).

## Progression and balancing
- NES gravity in frames per row (NTSC): level 0 = 48, 1 = 43, 2 = 38, 3 = 33, 4 = 28, 5 = 23, 6 = 18, 7 = 13, 8 = 8, 9 = 6, 10-12 = 5, 13-15 = 4, 16-18 = 3, 19-28 = 2, 29+ = 1 ([NES Tetris](https://tetris.wiki/Tetris_(NES,_Nintendo))). Roughly linear early (-5 frames per level), then a cliff at levels 8-9, then plateaus: players meet a new tier every 3 levels in the teens.
- NES DAS: 16-frame initial delay then repeat every 6 frames (NTSC). Line clear delay adds 17-20 frames. Level advance: first rise at min(start*10+10, max(100, start*10-50)) lines, then every 10 lines ([NES Tetris](https://tetris.wiki/Tetris_(NES,_Nintendo))).
- NES scoring: base 40/100/300/1200 for 1/2/3/4 lines times (level+1), soft drop 1 per cell ([Scoring](https://tetris.wiki/Scoring)). A Tetris is worth 4x four singles at the same level (1200 vs 4 x 40 = 160 is 7.5x), pushing players to stack for fours.
- Guideline scoring: Single 100, Double 300, Triple 500, Tetris 800, T-Spin Single 800, T-Spin Double 1200, T-Spin Triple 1600 (all x level); "difficult" clears (Tetris and T-spin line clears) get x1.5 back-to-back; combo 50 x combo x level; soft drop 1 per cell, hard drop 2 per cell; perfect clear bonuses 800/1200/1800/2000 (3200 for B2B Tetris) x level ([Scoring](https://tetris.wiki/Scoring)).
- Guideline Marathon gravity (G per level 1-15): 0.0167, 0.021, 0.027, 0.035, 0.047, 0.064, 0.088, 0.124, 0.178, 0.260, 0.388, 0.59, 0.92, 1.46, 2.36, from Time = (0.8 - (level-1) x 0.007)^(level-1) seconds per row ([Marathon](https://tetris.wiki/Marathon)). Variable-goal (5 x level) was phased out around 2010.
- Game Boy: gravity 53 frames per row at level 0 down to 3 at level 20; DAS 24 frames; soft drop 1/3 G; max score 999,999; "Heart levels" are not score-boosted ([Game Boy](https://tetris.wiki/Tetris_(Game_Boy))).
- Randomizer ladder: NES uses a 2-roll reroll (first roll 0-7, reject if equal to previous or the dummy 7, then reroll 0-6) and can flood or drought; modern 7-bag deals each piece once per 7, so at most 12 pieces between two I pieces and S/Z runs are capped at 4 ([Random Generator](https://tetris.wiki/Random_Generator), [NES Tetris](https://tetris.wiki/Tetris_(NES,_Nintendo))).

## Story and quest design
- None. Meaning is in the loop. Music supplies identity: Korobeiniki (Game Boy Music A) is mandated as the franchise theme by Tetris Company guidelines; NES used Tchaikovsky, the Elektronika original had no music ([Wikipedia](https://en.wikipedia.org/wiki/Tetris)).
- Structure comes from modes: Marathon, 40-line sprint, Ultra, battle (recall for sprint/ultra names), B-Type garbage clearing as a mini-objective ([Game Boy](https://tetris.wiki/Tetris_(Game_Boy))).
- Meta-progression is only a start-level choice and score leaderboards; the Tetris Effect (perceiving patterns after play, Goldsmith 1994) is the cultural narrative ([Wikipedia](https://en.wikipedia.org/wiki/Tetris)).

## Enemy and opponent intelligence
- The "opponent" is the randomizer and gravity curve, not an AI: the piece sequence is the adversary, softened by 7-bag, next queue and hold ([Random Generator](https://tetris.wiki/Random_Generator), [Hold piece](https://tetris.wiki/Hold_piece)).
- Versus modes are the AI case: Game Boy Link Cable was the first widely distributed 2-player garbage battle ([Game Boy](https://tetris.wiki/Tetris_(Game_Boy))). In a Japanese 1993 Tetris with character-based versus, balancing the AI was hard because human players keep improving; an expert mode was added a day before the deadline ([Shmuplations](https://shmuplations.com/tetris/)).
- Tetris 99 competitive rules ([Tetris 99](https://tetris.wiki/Tetris_99)): 99 players; garbage sent per clear: Single 0, Double 1, Triple 2, Tetris 4, T-Spin Single 2, T-Spin Double 4, T-Spin Triple 6, Mini T-Spin Double 1, B2B +1, All Clear +4; combo bonus 1-2 = +1, 3-4 = +2, 5-6 = +3, 7-9 = +4, 10+ = +5. Garbage queue holds at most 12 lines with a landing delay that shrinks as players die; at most 20 lines can be sent per clear. Badges raise attack power in tiers 25/50/75/100 percent at 2/6/14/30 cumulative badges. Targeting modes: Badges, KOs, Attackers, Randoms; extra attack when many opponents target you (+1, +3, +5, +7, +9 for 2, 3, 4, 5, 6+). When 50 remain, gravity rises toward 1G.
- Design intent of special moves in versus: add unpredictability and narrow skill gaps (Hara, [Shmuplations](https://shmuplations.com/tetris/)).

## Feel
- Pajitnov: the appeal is a "balance of real-time and randomness" with the rhythm of falling blocks ([Shmuplations](https://shmuplations.com/tetris/)).
- Input forgiveness: lock delay and move-reset, ghost piece, hold, kick tables, buffered IRS/IHS (optional in later games) ([Guideline](https://tetris.wiki/Tetris_Guideline)).
- Readability: fixed-size grid, 7 colors (Gerasimov added color and a falling timer on the PC port, Pavlovsky added a scoreboard) ([Wikipedia](https://en.wikipedia.org/wiki/Tetris)).
- Speed curve is the difficulty UI: the player feels each gravity tier as a new rhythm; at 1G (about 20G in some modes) the piece lands instantly and lock delay becomes the only skill room ([Marathon](https://tetris.wiki/Marathon), [Lock delay](https://tetris.wiki/Lock_delay)). TGM2/TGM3 push lock delay to 15 and 8 frames in their hardest modes.
- Soft-drop and clear audio are the reward channel (recall).

## Primitives to steal
- **Bag Randomizer** - deal each of N items once per cycle (7-bag), bounding droughts to 12 and streaks to 4. Why: variance stays fun, never a lie of the "dice hate me" kind. Not when streaks are the intended tension (NES-style flood moments).
- **Gravity Tier Curve** - difficulty is one number (frames per row) with plateaus every few levels and a hard cliff (NES 8 to 6 at levels 8-9). Why: players feel a new rhythm without new rules. Not when difficulty should come from composition rather than speed.
- **Superlinear Combo Reward** - a four-line clear pays 7.5x four singles (NES) or 800 vs 400 for 4 singles (Guideline), tying score to risky stacking. Why: converts safe play into a choice. Not when risk cannot be recovered from (instant fail).
- **Move-Reset Lock Delay** - 0.5 s grace, reset by moves but capped at 15. Why: forgiving yet anti-stall. Not when stalling is itself the strategy to preserve.
- **Hold Slot** - one reversible deferral, locked after use until the next lock. Why: converts bad luck into a decision. Not when scarcity of choice is the point (classic purist modes).
- **Garbage Economy** - attack lines by clear difficulty, a 12-line pending queue, targeting modes and badge scaling. Why: versus loops with comeback pressure and a visible threat meter. Not when there are fewer than about 4 players or no way to spectate the queue.

## What the designers said
- Pajitnov: the rule is simple because a filled row has "no reason to keep on the screen"; the core mechanics will always remain the same ([TIME](https://time.com/2837390/tetris-at-30-pajitnov-interview/)).
- Pajitnov: the gameplay works because of a good balance of real-time and randomness ([Shmuplations](https://shmuplations.com/tetris/)).
- Hara (1993 versus game): special moves add unpredictability and narrow skill gaps; every character should be balanced and appealing ([Shmuplations](https://shmuplations.com/tetris/)).

## Sources
[Wikipedia: Tetris](https://en.wikipedia.org/wiki/Tetris); [Wikipedia: Pajitnov](https://en.wikipedia.org/wiki/Alexey_Pajitnov); [Tetris Guideline](https://tetris.wiki/Tetris_Guideline); [Scoring](https://tetris.wiki/Scoring); [NES Tetris](https://tetris.wiki/Tetris_(NES,_Nintendo)); [Random Generator](https://tetris.wiki/Random_Generator); [SRS](https://tetris.wiki/Super_Rotation_System); [T-Spin](https://tetris.wiki/T-Spin); [Game Boy](https://tetris.wiki/Tetris_(Game_Boy)); [Tetris 99](https://tetris.wiki/Tetris_99); [Lock delay](https://tetris.wiki/Lock_delay); [DAS](https://tetris.wiki/Delayed_Auto_Shift); [Hold piece](https://tetris.wiki/Hold_piece); [Marathon](https://tetris.wiki/Marathon); [Tetris wiki: Pajitnov](https://tetris.wiki/Alexey_Pajitnov); [Shmuplations 1993 interview](https://shmuplations.com/tetris/); [TIME interview](https://time.com/2837390/tetris-at-30-pajitnov-interview/). Blocked: The Guardian.
