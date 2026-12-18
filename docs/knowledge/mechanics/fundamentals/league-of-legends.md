# League of Legends (2009, Riot Games)

Depth note: numbers are from the official wiki and Riot dev posts as of patch ~V26.x; many values change every patch, so re-check before encoding. Designer interviews were not reached (web search quota ran out mid-lane); "what the designers said" leans on Riot dev posts.

## Core loop and session shape
- 5v5 MOBA on Summoner's Rift: destroy the enemy Nexus; three lanes guarded by turrets, three inhibitors per base (destroying one spawns super minions in that lane), jungle with neutral monsters, epic objectives (Rift Herald, dragons, Baron Nashor) giving team-wide bonuses ([Wikipedia: LoL](https://en.wikipedia.org/wiki/League_of_Legends)).
- Levels and items reset every match; matches run from about 15 minutes to over an hour ([Wikipedia](https://en.wikipedia.org/wiki/League_of_Legends)).
- Standard setup: top, mid, jungle, two bottom ([Wikipedia](https://en.wikipedia.org/wiki/League_of_Legends)).
- Start gold 500; passive 20.4 gold per 10 s from 1:05 on Summoner's Rift ([LoL Wiki: Gold](https://wiki.leagueoflegends.com/en-us/Gold)).
- Minion waves: first at 0:30, every 30 s; every 25 s from 14:00; every 20 s from 30:00; each wave has 3 melee, 3 casters, plus a siege minion every 3 waves from 1:30 (every 2 waves from 14:00, every wave after 25:00) ([LoL Wiki: Minion](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends))).
- Meta-loop: ranked ladder of ten tiers Iron to Challenger; free-to-play funded by cosmetics only ([Wikipedia](https://en.wikipedia.org/wiki/League_of_Legends)).

## Abilities and player possibilities
- Each champion has a unique kit (4 abilities, ult from level 6 (recall for 6/11/16 gating)), and two summoner spells chosen pre-game: Flash 300 s, Teleport 300-420 s, Ignite 180 s, Barrier 180 s, Heal/Ghost/Cleanse/Exhaust 240 s, Smite 90 s ([LoL Wiki: Summoner spell](https://wiki.leagueoflegends.com/en-us/Summoner_spell)).
- Build space: six item slots (recall), runes (recall), plus a per-match level-up order; level cap 18 in the standard mode ([LoL Wiki: Experience](https://wiki.leagueoflegends.com/en-us/Experience_(champion))).
- Item-gold income items (400 gold) give 3/5/9 gold per 10 s but only one can be held ([LoL Wiki: Gold](https://wiki.leagueoflegends.com/en-us/Gold)).
- Resource and risk: gold, XP and the shared wave state; trading HP for last-hits, positioning versus ganks, vision.
- Mastery ceiling: mechanical (last-hitting minions each wave), macro (rotations, objective timing), draft (champion counters).
- Heritage: last-hitting, item recipes and a boss (Roshan) came from DotA Allstars via designer Guinsoo, later hired by Riot ([Wikipedia: DotA](https://en.wikipedia.org/wiki/Defense_of_the_Ancients)).

## Progression and balancing
- XP to reach level n is 280 for level 2, rising by 100 per level to 1,880 for level 18; cumulative 18,360 ([LoL Wiki: Experience](https://wiki.leagueoflegends.com/en-us/Experience_(champion))).
- Catch-up XP: minions give +20% per level below the minion's level (to +240% at six below) after minion level 6; solo kills give about 20% extra per full level above you ([LoL Wiki: Experience](https://wiki.leagueoflegends.com/en-us/Experience_(champion)), [Dignitas](https://dignitas.gg/articles/recovering-from-a-rough-early-game-comeback-mechanics)).
- Minion gold: melee 20, caster 14, siege about 50 rising to 69 by 30:00; average gold per wave about 119 at 0:30 and 148 at 25:00 ([LoL Wiki: Minion](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends))).
- Kill bounty: 300 gold at levels 1-6, +10 per level to 420 at level 18; First Blood +100; minimum 50; assist half the kill bounty split among assisters ([LoL Wiki: Champion gold bounties](https://wiki.leagueoflegends.com/en-us/Champion_gold_bounties)).
- Shutdown bounty: accrues 1 gold per 3 gold earned from kills/assists; 1 per 20 from farm when neutral or ahead, 1 per 7 when negative; a single kill pays at most 700 above base; death depreciation 1 per 3.5; shutdown gold suppressed after 6:00 when the team is not convincingly winning ([LoL Wiki](https://wiki.leagueoflegends.com/en-us/Champion_gold_bounties), [Strafe](https://www.strafe.com/articles/read/lol-bounty-system-guide/)).
- Objective Bounties: only after 14 min, activate 60 s after a team falls below a loss threshold, scale up to 60% by deficit, threshold weighted mostly on gold then XP, dragons, turrets ([Strafe](https://www.strafe.com/articles/read/lol-bounty-system-guide/)).
- Armor: damage taken = raw x 100/(100+armor): 100 armor halves it (500 of 1000), 200 armor takes 333 ([LoL Wiki: Armor](https://wiki.leagueoflegends.com/en-us/Armor)).
- Death timer: base 10 s (levels 1-2) to 52.5 s (level 18); time factor adds 0 to 50% after 15 min (e.g. 78.75 s max) ([LoL Wiki: Death](https://wiki.leagueoflegends.com/en-us/Death)).
- Champion balance framework: four player groups (Average, Skilled, Elite = top 0.5%, Professional); a champion overperforming in ANY group is a nerf candidate, underperforming in ALL four is a buff candidate; meta-diversity target snapshot: 93% of the roster viable in solo queue; roster 148 ([Riot: balance framework](https://www.leagueoflegends.com/en-us/news/dev/dev-balance-framework-update/)).
- Monetisation: skins in five tiers ($4-$25), no gameplay effect; about 4% paying (2014 analyst estimate) ([Wikipedia](https://en.wikipedia.org/wiki/League_of_Legends)).

## Story and quest design
- No in-match story; lore, champion bios and seasonal events live outside the match (recall). Narrative is delivered by champion voice lines and kill/objective announcements (recall).
- Quest-like structures exist as small role quests in non-standard modes: Jungle Quest +10 gold per camp, Botlane Quest +300 on completion, Top Lane Role Quest raises level cap to 20 ([LoL Wiki: Gold](https://wiki.leagueoflegends.com/en-us/Gold), [Experience](https://wiki.leagueoflegends.com/en-us/Experience_(champion))).
- Match arc is the story: laning (to ~14:00), objectives, teamfights, siege; the minion wave cadence tightens at 14:00 and 30:00, a built-in pacing tempo ([LoL Wiki: Minion](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends))).
- Rotating modes (ARAM, URF, One for All, TFT) refresh the loop ([Wikipedia](https://en.wikipedia.org/wiki/League_of_Legends)).

## Enemy and opponent intelligence
- The opponent is human; AI is minions, monsters, turrets (aggro = targeting priority of AI units) ([LoL Wiki: Aggro](https://wiki.leagueoflegends.com/en-us/Aggro)). Minions match the team's average champion level, and gain strength every 90 s; minion pushing buff from 3:30, up to +60% damage ([LoL Wiki: Minion](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends))).
- Super minions as anti-stalemate and siege minions as the controlled strong unit per wave ([LoL Wiki: Minion](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends))).
- Co-op vs AI tiers: Intro (bots stay in fountain a few minutes, slow reactions, respawn about 10 s at 20 min), Beginner (larger pool, no item actives, uses summoner spells), Intermediate (no line-of-sight needed for targeted abilities, ganks often, dodges abilities when retreating); bots don't jungle ([LoL Wiki: Co-op vs. AI](https://wiki.leagueoflegends.com/en-us/Co-op_vs._AI), flagged outdated V11.5).
- Comeback is itself a "director": the system tells the trailing team where value is (objective bounties) ([Riot: comeback mechanics](https://www.leagueoflegends.com/en-us/news/dev/quick-gameplay-thoughts-2-25-comeback-mechanics/)).

## Feel
- Dense, readable numeric feedback: scoreboard shows bounties of 150+ gold in +50 steps ([Strafe](https://www.strafe.com/articles/read/lol-bounty-system-guide/)); gold per CS is constant enough to learn.
- Readability trade-off: Riot says players overvalue gold leads and undervalue XP leads and dragons in bounty activation ([Riot](https://www.leagueoflegends.com/en-us/news/dev/quick-gameplay-thoughts-2-25-comeback-mechanics/)).
- Isometric camera and champion silhouettes (recall); click-to-move control with targeted abilities (recall).
- Escape-valve forgiveness: Flash at a 300 s cooldown is a once-per-fight panic button ([LoL Wiki: Summoner spell](https://wiki.leagueoflegends.com/en-us/Summoner_spell)).

## Primitives to steal
1. **Capped Bounty on Streaks** - bounty rises 1 per 3 gold earned, max 700 above base per kill; reset on death. Why: leaders are visible targets, trailing team has a path. Not in single-player power fantasies.
2. **Loss-Threshold Objective Bounty** - after 14 min, a team behind on gold/XP/objectives (60 s delay) gets scaled bonuses for objectives, up to 60%, suppressing shutdown gold. Why: comeback comes from the leader's mistakes, not a gift. Not in short rounds.
3. **Tightening Wave Cadence** - 30 s, then 25 s at 14:00, then 20 s at 30:00; super minions after inhibitors. Why: forces the game to end. Not in games with fixed round length.
4. **Death Timer Scaling** - base 10 s up to 52.5 s by level, plus up to +50% by time. Why: late deaths cost the map. Not in respawn-heavy shooters.
5. **Armor Diminishing Returns** - damage x 100/(100+armor). Why: stacking stays useful without immunity. Not when you want linear scaling.
6. **Multi-Cohort Balance Rule** - nerf if overperforming in ANY of four skill groups; buff only if underperforming in ALL. Why: protects each audience tier. Not in tiny player pools.

## What the designers said
- Riot: comeback mechanics give losing teams "an achievable but difficult path" back; they must be earned, trailing team is roughly 40% or lower to win, a lead is an advantage and not a guaranteed win ([Riot](https://www.leagueoflegends.com/en-us/news/dev/quick-gameplay-thoughts-2-25-comeback-mechanics/)).
- Riot: balance framework only decides which champions need work, not how; the team sometimes overrides it (as with Yuumi) ([Riot](https://www.leagueoflegends.com/en-us/news/dev/dev-balance-framework-update/)).
- Riot says tuning comebacks is a very fine line; too strong and early leads stop mattering, too weak and snowballs dominate ([Riot](https://www.leagueoflegends.com/en-us/news/dev/quick-gameplay-thoughts-2-25-comeback-mechanics/)).

## Sources
- [Wikipedia: League of Legends](https://en.wikipedia.org/wiki/League_of_Legends), [Wikipedia: DotA](https://en.wikipedia.org/wiki/Defense_of_the_Ancients)
- [Riot: comeback mechanics](https://www.leagueoflegends.com/en-us/news/dev/quick-gameplay-thoughts-2-25-comeback-mechanics/), [Riot: balance framework](https://www.leagueoflegends.com/en-us/news/dev/dev-balance-framework-update/)
- LoL Wiki: [Experience](https://wiki.leagueoflegends.com/en-us/Experience_(champion)), [Gold](https://wiki.leagueoflegends.com/en-us/Gold), [Armor](https://wiki.leagueoflegends.com/en-us/Armor), [Champion gold bounties](https://wiki.leagueoflegends.com/en-us/Champion_gold_bounties), [Minion](https://wiki.leagueoflegends.com/en-us/Minion_(League_of_Legends)), [Death](https://wiki.leagueoflegends.com/en-us/Death), [Co-op vs. AI](https://wiki.leagueoflegends.com/en-us/Co-op_vs._AI), [Summoner spell](https://wiki.leagueoflegends.com/en-us/Summoner_spell), [Aggro](https://wiki.leagueoflegends.com/en-us/Aggro)
- [Strafe: bounty guide](https://www.strafe.com/articles/read/lol-bounty-system-guide/), [Dignitas: comeback mechanics](https://dignitas.gg/articles/recovering-from-a-rough-early-game-comeback-mechanics)
