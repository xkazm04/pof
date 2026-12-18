# Heroes of Might and Magic III (1999, New World Computing)

## Core loop and session shape
- Weekly rhythm: heroes explore the adventure map, flag mines and dwellings, then fight tactical battles on a hex grid; creature growth refills on the first day of each week [Growth](https://heroes.thelazy.net/index.php/Creature_growth).
- Eight factions at release (nine with Armageddon's Blade); base game ships 7 campaigns and 50 skirmish maps [Wikipedia](https://en.wikipedia.org/wiki/Heroes_of_Might_and_Magic_III).
- Lineage: King's Bounty (1990) is credited as precursor (weekly bounties, stack-per-square combat, creature mood, weekly upkeep) [Wikipedia KB](https://en.wikipedia.org/wiki/King%27s_Bounty).
- Session shape (recall): a map lasts hours; week 1 is a land-grab, weeks 2-4 contest dwellings, then a Grail hunt or elimination.

## Abilities and player possibilities
- Verbs: move hero, flag, recruit, build one town building per day (recall), cast one spell per combat round after a stack acts, wait/defend, retreat/surrender [Combat](https://heroes.thelazy.net/index.php/Combat).
- Build space: 28 secondary skills (30 with HotA), 3 levels each (basic/advanced/expert), up to 8 per hero, no unlearning [Skills](https://heroes.thelazy.net/index.php/Secondary_skill).
- Level-up offers 2 choices: one upgrade of an owned skill (left), one new class-weighted skill (right); Wisdom and a School of Magic are guaranteed to appear within fixed intervals, so key spellcasting is never locked out [Skills](https://heroes.thelazy.net/index.php/Secondary_skill).
- Army formation is a build decision: Loose spreads stacks against splash (Fireball, dragon breath), Tight protects archers [Combat](https://heroes.thelazy.net/index.php/Combat).
- Diplomacy and creature "joining" turn gold and hero army composition into an alternative to fighting (see AI section).
- Risk/reward: Good morale gives an extra action, bad morale freezes a stack; luck doubles or halves damage; mixing towns costs morale (one town type +1, three to seven types -1 to -5) [Morale](https://heroes.thelazy.net/index.php/Morale).
- Mastery ceiling: hero level cap 74 in HotA, XP table runs to ~1.8 billion, so the cap is never a design constraint [Experience](https://heroes.thelazy.net/index.php/Experience).

## Progression and balancing
- Creature growth by tier (Castle): L1 14, L2 9, L3 7, L4 4, L5 3, L6 2, L7 1 per week; tiers 5-7 are 3/2/1 in every town [Growth](https://heroes.thelazy.net/index.php/Creature_growth). This yields roughly equal "power budget" per tier via count falling as unit strength rises.
- Growth modifiers apply in order with rounding down: Citadel x1.5, Castle x2, Statue of Legion, Horde building, +1 per flagged external dwelling, Grail x1.5 last. Unowned towns grow at half [Growth](https://heroes.thelazy.net/index.php/Creature_growth).
- Events: special week 25% (+5 to one creature), special month 40% (double creatures in week 1), plague 10% [Growth](https://heroes.thelazy.net/index.php/Creature_growth).
- Damage: final = base x (1 + 0.05 x (Attack-Defense) up to +300% at +60) ; negative difference cuts 2.5% per point, floored at -70% at -28. Luck strike x2; ranged at distance 10+ hexes or across wall x0.5 [Damage](https://heroes.thelazy.net/index.php/Damage).
- Modifiers are additive for bonuses and multiplicative for reductions (Armorer up to 15%, Shield 15/30%, Air Shield 25/50% vs ranged) [Damage](https://heroes.thelazy.net/index.php/Damage).
- Morale/luck odds (true values, manual is wrong): +3 12.5%, +2 8.3%, +1 4.2%; -1 8.3%, -2 16.7%, -3 25%. Negative side is deliberately harsher [Morale](https://heroes.thelazy.net/index.php/Morale), [Luck](https://heroes.thelazy.net/index.php/Luck).
- XP: 1 XP per HP of enemy creatures killed; defeating a hero or taking a town 500 XP; thresholds 1,000 / 2,000 / 3,200 / 4,600 / 6,200 for levels 2-6 [Experience](https://heroes.thelazy.net/index.php/Experience).
- Hero class stat gain at levels 2-9: Knight 35/45/10/10 (A/D/SP/K), Wizard 10/10/40/40, Barbarian 55/35/5/5; levels 10+ converge to 30/30/20/20 or 20/20/30/30 [Classes](https://heroes.thelazy.net/index.php/Hero_class).
- Difficulty ratings: Easy 80%, Normal 100%, Hard 130%, Expert 160%, Impossible 200%. Impossible player starts with zero resources while AI gets 10,000 gold, +50% gold income [Difficulty](https://heroes.thelazy.net/index.php/Difficulty).
- Siege: needs a Fort; moats hold attackers for a round; Fortress 2-hex damaging moat, Tower land mines; arrow towers ignore ranged penalties [Combat](https://heroes.thelazy.net/index.php/Combat).

## Story and quest design
- Campaigns are authored scenario chains told from alternating viewpoints on Antagarich, with a story shift to the Gryphonheart dynasty and the Kreegan [Wikipedia](https://en.wikipedia.org/wiki/Heroes_of_Might_and_Magic_III).
- Quests inside maps are map objects (seer huts, Pandora's Boxes, Grail puzzle map): the Grail hunt is a map-wide objective that the AI starts at difficulty-dependent reveal thresholds [Difficulty](https://heroes.thelazy.net/index.php/Difficulty).
- Computer Gaming World praised depth but criticized uneven campaign pacing [Wikipedia](https://en.wikipedia.org/wiki/Heroes_of_Might_and_Magic_III).
- Seer-hut specifics and campaign carry-over of heroes/artifacts: (recall).

## Enemy and opponent intelligence
- Neutral stacks decide fight, join, negotiate or flee from a Charisma-vs-Mood contest: Charisma = Strength + Diplomacy + Sympathy; Mood is 1-10 (random maps 4-10). If C < M they fight; join if Sy + D >= M; pay-to-join if Sy + D + 2 >= M; else flee [Wandering monsters](https://heroes.thelazy.net/index.php/Wandering_monsters).
- Strength term: k = H x hero strength / AI strength; k >= 7 gives +11, 1-7 gives 2(k-1), below 0.333 gives -3. Weak neutrals fear strong heroes [Wandering monsters](https://heroes.thelazy.net/index.php/Wandering_monsters).
- Wandering stacks grow 10% per week from week 2; battlefield splits into 1-7 stacks inversely by relative strength [Wandering monsters](https://heroes.thelazy.net/index.php/Wandering_monsters).
- AI handicaps scale by tier, not just bonuses: Easy builds every 2 days and no Grail search; Hard builds daily and evaluates enemy hero strength; hero caps 3/4/5/6 at Normal/Hard/Expert/Impossible [Difficulty](https://heroes.thelazy.net/index.php/Difficulty).
- Difficulty is mostly economic (Expert +25% gold, Impossible +50%), a known weakness of this model.
- AI hero target selection and tactics: (recall) targets weakest/richest, often exposed.

## Feel
- Battle turn order is shown as an initiative queue by speed; ties go to the side that acted less recently; attacker gets first move [Combat](https://heroes.thelazy.net/index.php/Combat).
- 11 x 15 hex field; speed 13 reaches opposite stack, so speed values double as map-scale readability [Combat](https://heroes.thelazy.net/index.php/Combat).
- Defend gives +20% defense and ends the turn; Wait delays acting within a phase; this lets players trade tempo for position [Combat](https://heroes.thelazy.net/index.php/Combat).
- Good morale resolves visibly mid-round, bad morale is announced on the stack's turn; players can read swings (recall).

## Primitives to steal
- **Tiered Weekly Growth Table** - 7 tiers where weekly counts fall 14/9/7/4/3/2/1 as unit power rises, with multiplicative building modifiers and half growth for unowned towns. Why: normalizes army power per tier and ties map control to income. Not for continuous-time games without a weekly beat.
- **Asymmetric Morale/Luck Dice** - bounded -3..+3 swing where the negative side is 2-3x likelier (25% vs 12.5%) and units can be immune. Why: variance with a reason to invest, losing is felt. Not for e-sports-grade fairness.
- **Charisma-vs-Mood Encounter Roll** - one formula decides fight/join/pay/flee from hero strength, kinship and skill. Why: converts combat avoidance into a build. Needs a visible readout of the odds.
- **Class-Weighted Offer Pair** - level-up shows two options (upgrade owned vs new weighted) with guaranteed "must-have" skills on a counter. Why: flavor by class without dead-end runs. Avoid where choice-free builds are wanted.
- **Attack-Defense Linear Delta With Floors/Ceilings** - +5%/-2.5% per point capped at x4 and x0.3. Why: a single legible number and an anti-snowball floor. Not for games with per-hit armor.
- **Difficulty by Handicap Ladder** - mix of AI economy bonus and behaviour unlocks (build cadence, hero cap) per tier. Why: avoids pure cheating. Weak if the tactical AI stays dumb.

## What the designers said
- Jon Van Caneghem is credited as designer of Heroes I-III and credits King's Bounty as the precursor in the Heroes III manual (as reported on [Wikipedia KB](https://en.wikipedia.org/wiki/King%27s_Bounty)). No further first-person interview text could be fetched in this session (search budget exhausted); treat designer quotes as missing.

## Sources
- https://heroes.thelazy.net/index.php/Morale
- https://heroes.thelazy.net/index.php/Damage
- https://heroes.thelazy.net/index.php/Luck
- https://heroes.thelazy.net/index.php/Creature_growth
- https://heroes.thelazy.net/index.php/Secondary_skill
- https://heroes.thelazy.net/index.php/Combat
- https://heroes.thelazy.net/index.php/Experience
- https://heroes.thelazy.net/index.php/Difficulty
- https://heroes.thelazy.net/index.php/Hero_class
- https://heroes.thelazy.net/index.php/Wandering_monsters
- https://heroes.thelazy.net/index.php/Neutral_creatures
- https://en.wikipedia.org/wiki/Heroes_of_Might_and_Magic_III
- https://en.wikipedia.org/wiki/Heroes_of_Might_and_Magic
- https://en.wikipedia.org/wiki/King%27s_Bounty
- https://en.wikipedia.org/wiki/Jon_Van_Caneghem
