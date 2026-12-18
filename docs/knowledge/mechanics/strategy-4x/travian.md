# Travian (2004, Gerhard Mueller, later Travian Games)
> Deep pass 2026-12-18. Numbers come from the open-source fan calculator kirilloid/travian (T3/T4/T5 model files), which reimplements the live formulas; it is not an official source. (recall) marks unverified memory.

## Core loop and session shape
- Browser MMO on a persistent "server round": one village with an 18-field resource ring and up to 22 village-centre slots; four resources (wood, clay, iron, crop), crop doubles as army upkeep ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).
- Session shape is check-in based: queue a building, queue troops, send a raid, log off; the clock does the work. Rounds end when wonder plans appear (about day 200) and the first player to reach Wonder level 100 wins; Natars attack every 5 wonder levels until level 95 ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).
- Server speed is a single transform: the "3x" mode divides unit training/research and building time by 3 and doubles unit speed ([speeds.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/speeds.ts)). Round length is therefore a tuning dial, not a redesign.

## Abilities and player possibilities
- Verbs: build/upgrade, train troops, raid (steal, low losses), attack (full battle), reinforce allies, found a village (3 settlers at 750 of each resource), conquer (administrator drops loyalty to 0; capitals cannot be conquered) ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).
- Three launch tribes with 10 troop types each; later Huns, Egyptians, Spartans, Vikings. Each tribe leans on a different resource for its troops (Romans iron, Teutons wood, Gauls clay) ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).
- Defence build space: tribe-specific walls (City Wall base 1.030 per level, Earth Wall 1.020, Palisade 1.025; each also adds flat defence 10/6/8 per level) ([t4 buildings.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t4/buildings.ts)), plus Cranny to hide resources.
- Hero unit (T3+): skills strength, offense bonus, defense bonus, resources; strength = skill x (100 for Romans, 80 others) + 100; resource skill gives 6 per point ([t4 hero.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t4/hero.ts)). Mastery ceiling lives in alliance coordination (timed multi-wave attacks), not in buttons.

## Progression and balancing
- Cost curve: building cost at level L = base cost x k^(L-1), rounded to 5. k = 1.67 for resource fields (max level 20-21), k = 1.28 for infrastructure (max 20). Build time = a x 1.16^(L-1) - 1875 seconds style formula for infrastructure; fields use 1.6 growth ([base buildings.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/buildings.ts)).
- Sample base costs (wood, clay, iron, crop): Woodcutter 40/100/50/60, Cropland 70/90/70/20, Main Building 70/40/60/20, Barracks 210/140/260/120, Palace 550/800/750/250 ([base buildings.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/buildings.ts)). Level-1 build times: Cropland 150, Woodcutter 260, Main Building 2000 (units as in source).
- Fast fields (k 1.67) make the early economy a compounding race; slow infrastructure (k 1.28) is the unlock gate. T4 inflates production x1.4 via a `prod4` multiplier ([t4 buildings.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t4/buildings.ts)).
- Expansion gate: culture points. T5 formula: for n villages, CP needed = 10000 x [0, 0, 0.1, 0.5, 1, 2, 4][n] for n<7, else ceil(0.16 x (n-2)^2.33) x 10000 ([t5 culture.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t5/culture.ts)). Each new village is super-linearly more expensive, which caps sprawl.
- Combat: ratio = off/def; normal attack losses: attacker min(1/x,1), defender min(x,1) where x = ratio^immensity; immensity = clamp(3.7184 - 2 x n^0.015, 1.2578, 1.5) with n total units involved; lone attacker below 84.5 points dies ([combat.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/combat/combat.ts), [t3 fns.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t3/combat/fns.ts)). Defence has a flat village base of 10 and wall multiplier (1 + wall bonus).
- Anti-bully morale: if attacker population exceeds defender's, morale = max(0.667, popRatio^(-0.2 x min(ptsRatio,1))) ([base fns.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/combat/fns.ts)). Catapult morale clamps (pop ratio)^-0.3 to [0.333, 1].
- Protection: beginner's protection (length per server) blocks attacks at the start ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).

## Story and quest design
- No narrative; "story" is the round arc (settle, grow, war, Natars, wonder). Natars are the scripted end-game antagonist ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).
- Quest chain (T4): 43 quests in three sections (military 15, resources 12, game world 16); each has a `check` condition (building levels, hero strength, adventures, villages) and a `bonus` (resources, XP, silver, gold, culture points, Plus days, units). Chaining is implicit: the same building at rising levels ([quests.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t4/quests.ts)). Example: second village grants 48 hours of Plus; 10 adventures grants 500 silver.
- Quests are a tutorial that doubles as a build-order script and a monetisation taster.

## Enemy and opponent intelligence
- The opponents are other humans; the only AI-like actors are Natars and oases animals (recall). Threat is therefore social: alliances capped at 60 members, then split into wings that cannot share reports or chat ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).
- Scouting is a unit class: a `scan` wave where attacker losses = min((defPoints/offPoints)^1.5, 1) and defender loses nothing ([combat.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/combat/combat.ts)); information is cheap to buy, costly to fail.
- Fog is the main "AI": hidden stock (cranny), hidden troop counts, travel time as the only warning.

## Feel
- Latency is intentional: everything has a timer, so feedback is the countdown and the report. Interface was called ugly but functional by critics ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).
- Unit speed and travel time give readable "I can intercept in N minutes" planning. Rounding helpers (0.001, 0.0001) in the model show the formulas are tuned to be inspectable by third-party calculators, which helped the community.

## Primitives to steal
- **Compounding Fast Track, Slow Gate**: cheap resource fields (k 1.67, capped at level 20) vs. expensive infrastructure (k 1.28 but long timers). Why: the economy feels like growth, the unlock feels like a decision. Not for short-session mobile games without push notifications.
- **Super-Linear Expansion Gate**: village n needs CP table [0,0,0.1,0.5,1,2,4] then 0.16 x (n-2)^2.33. Why: bounded sprawl without hard caps. Not for games where growth is the reward loop.
- **Population-Based Morale**: attacker morale falls with population ratio, floor 0.667. Why: protects small players from farming by large ones with a single readable formula. Not for games where farming is the genre.
- **Sub-Linear Casualty Exponent (immensity)**: exponent shrinks from 1.5 toward 1.26 as armies grow, so big battles are less one-sided. Why: stops snowball loss ratios at scale.
- **Quest-As-Build-Order**: quests check building levels in rising steps and pay resources. Why: onboarding that keeps the economy moving. Avoid when rewards distort the economy balance.
- **Round Speed Dial**: one divisor/multiplier set (training /3, speed x2) makes a 3x server. Why: variant rounds for free. Not for real-time twitch games.

## What the designers said
- No design interviews were found in this pass. Wikipedia records that Gerhard Mueller built it as a PHP hobby project as a chemistry student, and that Travian Games was founded in July 2005 after unexpected success ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).
- Critics, not designers: Christian Donlan called the V2 interface ugly yet functional; Critical Gamers compared its layout to Settlers of Catan ([Wikipedia](https://en.wikipedia.org/wiki/Travian)).

## Sources
- [Wikipedia Travian](https://en.wikipedia.org/wiki/Travian)
- [kirilloid base/buildings.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/buildings.ts), [t4/buildings.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t4/buildings.ts)
- [base/combat/combat.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/combat/combat.ts), [base/combat/fns.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/combat/fns.ts), [t3/combat/fns.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t3/combat/fns.ts)
- [t5/culture.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t5/culture.ts), [t4/hero.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t4/hero.ts), [t4/quests.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/t4/quests.ts)
- [base/units.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/base/units.ts), [speeds.ts](https://raw.githubusercontent.com/kirilloid/travian/master/src/model/speeds.ts)
