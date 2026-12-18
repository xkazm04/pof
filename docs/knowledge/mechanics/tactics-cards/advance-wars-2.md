# Advance Wars 2: Black Hole Rising (2003, Intelligent Systems)
> Deep pass 2026-12-18. (recall) = unverified memory. Formula wikis (AWBW fandom, WarsWiki, GameFAQs) returned 402/403, so the damage formula is NOT verified. Tags: [AW2] https://en.wikipedia.org/wiki/Advance_Wars_2:_Black_Hole_Rising, [AW1] https://en.wikipedia.org/wiki/Advance_Wars, [DS] https://en.wikipedia.org/wiki/Advance_Wars:_Dual_Strike, [DoR] https://en.wikipedia.org/wiki/Advance_Wars:_Days_of_Ruin, [WARS] https://en.wikipedia.org/wiki/Wars_(series), [AWBW] https://awbw.amarriner.com/damage.php.

## Core loop and session shape
- Each turn: capture properties for income, build units at factories/airports/ports with that income, move and attack with each unit, end turn. Win by destroying all enemy units or capturing the enemy HQ; some maps add special objectives such as destroying the Black Cannon ([AW2], [AW1]).
- AW2 campaign: non-linear mission selection over five continents tied to five countries; ranks earned per mission raise the shop tier; a Hard Campaign with modified maps and starting units unlocks after the regular one ([AW2]).
- After each map the player is ranked on speed (days), power (enemy units destroyed) and technique (survival percentage of units) ([AW1], [DS]). Ranking gives a replay incentive and an "expert line" without gating progress.
- Other modes: War Room (maps starting at a disadvantage), Versus (hotseat), Link, Design (map editor), Battle Maps shop where points buy content ([AW2]).
- Series lineage: Famicom Wars (Aug 1988, Red Star vs Blue Moon) to the 2001 Western debut ([WARS]). Advance Wars shipped in North America on 10 September 2001; Japan release was cancelled and came in 2004 ([AW1]).
- Development style: Shimojo's team used "waves of excitement" to pace the game like films alternating calm and intense; designers playtested maps repeatedly, then Nintendo's debug team gave balance feedback; testing for AW2 was by Super Mario Club ([AW1], [AW2]).

## Abilities and player possibilities
- Verbs: move and then act (attack, capture, supply, load, hide, build), with some actions restricted by timing (e.g. indirect units cannot move and fire - recall) ([WARS]).
- 18 unit types across infantry, vehicles, ships, air in AW1; AW2 adds one new unit, the Neotank, plus the Missile Silo (AoE) and Pipeline (impassable wall) terrain and destroyable Black Hole buildings ([AW1], [AW2]).
- Fuel is a rule: ground units stop when out of fuel, air and naval units are destroyed; submarines burn more fuel while submerged ([AW1]).
- Terrain affects movement and defense, but air units ignore it; weather and fog of war limit vision ([AW1]).
- CO layer: 19 COs in AW2 (11 original + 8 new), many unlocked from the shop; each CO has a Power Meter; when full, a power buffs own units or debuffs enemies; examples Nell's critical-strike bonus and Olaf's snow ([AW1], [AW2]).
- AW2 adds the Super CO Power: the meter now has small and large stars; small stars fill for a regular power (leaving leftover charge), large stars for a Super power that drains the meter fully; frequent weak versus rare strong ([AW2]).
- Dual Strike later adds two COs per army, a Tag Power letting both Supers fire consecutively in one turn ("two turns in one"), CO experience and four skill slots ([DS]). Days of Ruin removed Tag and made CO powers local to a zone ([DoR]).
- Build space is in the economy and composition: what to buy each turn under a gold budget (recall: unit costs such as Infantry 1000, Tank 7000 are from memory, not verified).
- Mastery ceiling: order of moves within a turn (blocking, baiting, exploiting terrain stars), CO power timing, and income denial (recall).

## Progression and balancing
- No leveling in AW1/AW2: power is spatial and economic; progression is the unlock shop (rank-gated content) and CO unlocks ([AW2]).
- Damage (recall, unverified): damage% = base chart value x attacker CO modifier x attacker HP/10 x (200 - (defender CO modifier + terrain stars x defender HP))/100, plus a small luck roll; displayed HP is 1-10 though internal HP is 1-100. Terrain defence "stars" per tile (recall: plains 1, forest 2, mountain 4, city 3, HQ 4).
- The base damage matrix is large; AWBW lists a 25x25 table (e.g. Anti-Air versus B-Copter 120, versus Bomb 120, versus APC 50, versus Artillery 50) and "-" for impossible matchups ([AWBW](https://awbw.amarriner.com/damage.php)). This is the counter system: specialists multiply value over generalists.
- Income is per owned property per turn (recall: 1000 gold per property, from memory), so capturing is the main strategic lever.
- Super CO Power trade: leftover charge versus full drain tunes cadence ([AW2]).
- Reviews: AW2 Metacritic 89; reviewers faulted its similarity to the first game ("rehash", Eurogamer 6/10 vs 9/10 standalone) ([AW2]). Days of Ruin responded by rebalancing: powers toned down, meters fill 1 bar per 5 HP of damage dealt by units in the CO zone, unit prices re-adjusted ([DoR]).
- Days of Ruin scoring: Power, Technique and Speed each 0-150, total 0-450 ([DoR]); DS grades C-S ([DS]).

## Story and quest design
- Campaign missions are the narrative unit; AW2 plot: Sturm leads a Black Hole invasion of Macro Land with new COs Flak, Lash, Adder, Hawke; the Allied Nations win, then fight Sturm at the Death Ray; Hawke kills Sturm with Black Storm and takes over Black Hole ([AW2]).
- Tone: bright "pop design" and comedy with rounded characters even though buyers skewed to teenage boys; Days of Ruin turned grim and the series' fans responded mixed ([AW1], [WARS]).
- Missions use special objectives as teaching: capture a landmark, destroy a cannon, survive N days ([AW1], [AW2]).
- Field Training tutorial and a thorough tutorial replace the manual; Shimojo said Nintendo often found Intelligent Systems' mechanics "too sophisticated" and asked for simplification ([AW1]).
- Unlockables (maps, COs, palettes) retain players; Days of Ruin removed point-unlock gating ([DoR]).

## Enemy and opponent intelligence
- No AI source was reachable. Verified opponent structure: AI or human opponents with 2-4 armies, same rules for both, with fog and weather ([AW1]).
- AW2 uses scripted maps where the AI starts with specific units/handicaps (War Room and Hard Campaign start with disadvantages or modified starting units) ([AW2]).
- (recall) The AI values high-cost targets and kill-ability, will capture adjacent properties and tends to attack weak units; exploitable by baiting. Not verified.
- Black Hole buildings with HP and special objective structures create AI-versus-player asymmetries ([AW2]).
- Difficulty is mainly map handicap and fog, not smarter AI ([AW2]).

## Feel
- Readability is the product: 1-10 HP number on each unit, terrain stars, range overlays, bright palette ([AW1]; HP display (recall)).
- Short pop animations for attacks and CO power cut-ins make every power a spectacle ([AW1], [DS]).
- Dual Strike added a second screen and real-time Combat mode; Days of Ruin cut those for a unified tone ([DS], [DoR]).
- Days of Ruin's Flare was added to speed up fog-of-war stages and the Bike to increase tempo ([DoR]), showing tempo was treated as a tunable.

## Primitives to steal
1. **Properties-as-income, units-as-spend.** Rule: tiles you hold yield gold each turn; spend it on units. Why: converts map control to tempo, and snowballs are checked by exposure. Not for: games without a map to hold.
2. **CO power meter with two tiers.** Rule: small star fills give frequent weaker powers; large star fills a rare strong one that drains the meter. Why: player picks cadence versus impact. Not for: games with many simultaneous heroes.
3. **Specialist damage matrix.** Rule: base damage chart attacker x defender, with "-" for impossible; terrain stars subtract. Why: readable rock-paper-scissors across 18-25 unit types. Not for: small rosters (tune numbers instead).
4. **Rank grade on speed/power/technique.** Rule: three scores per map. Why: replay value for experts, no gating for novices. Not for: story-first games.
5. **Fuel for air/sea.** Rule: air/sea die at zero fuel. Why: caps airpower without nerfing it. Not for: short maps.
6. **Opt-in mastery content (War Room, Hard campaign).** Rule: handicapped starts for experts. Why: difficulty without changing the base. Not for: tiny content budgets.

## What the designers said
- Makoto Shimojo (director): Nintendo often found Intelligent Systems' mechanics "too sophisticated" and asked for adjustments; his goal was map variety so each player feels a map was made for them ([AW1](https://en.wikipedia.org/wiki/Advance_Wars)).
- Shimojo's team paced with "waves of excitement" like calm and intense film sections ([AW1]).
- Kentaro Nishimura (designer): the first game's success "shifted Nintendo's attitude over western tastes" ([AW1]).
- Days of Ruin developers: fans said "it's the same thing", which pushed the redesign ([DoR](https://en.wikipedia.org/wiki/Advance_Wars:_Days_of_Ruin)).

## Sources
- https://en.wikipedia.org/wiki/Advance_Wars_2:_Black_Hole_Rising
- https://en.wikipedia.org/wiki/Advance_Wars
- https://en.wikipedia.org/wiki/Advance_Wars:_Dual_Strike
- https://en.wikipedia.org/wiki/Advance_Wars:_Days_of_Ruin
- https://en.wikipedia.org/wiki/Wars_(series)
- https://awbw.amarriner.com/damage.php
- Blocked: fandom/GameFAQs/WarsWiki formula pages; no designer interview or AI source was reachable (search budget exhausted).
