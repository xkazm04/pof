# Command & Conquer: Red Alert 2 (2000, Westwood Pacific / Westwood Studios)

Research note: web search was unavailable for this lane (budget exhausted). Sources are fetched Wikipedia pages and ModEnc (the community rules.ini encyclopedia). ModEnc values are engine defaults or examples, not necessarily final balance; talks and postmortems could not be reached, so gaps are marked (recall) or empty.

## Core loop and session shape
- Goal: destroy opposing commanders' bases until they capitulate. Every aspect of play is tied to money, from ore and gem mining by trucks, captured oil derricks, crates and selling buildings; construction pauses when funds run dry rather than failing ([Wikipedia](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2)).
- Base building: a mobile construction vehicle deploys into a Construction Yard, structures are placed near existing ones, and nearly every structure is a tech-tree node. Losing key buildings or running short of power blocks advanced units ([Wikipedia C&C](https://en.wikipedia.org/wiki/Command_%26_Conquer)).
- Session: fast skirmishes, 10-20 minutes with rushes (recall). Soviets favor early conscript rushes, Allies scale to the late game and naval ([Wikipedia](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2)).
- Build time in minutes is (unit cost / 1000) x BuildSpeed; at BuildSpeed 1.5 a 1000-credit unit takes 1.5 minutes ([ModEnc BuildSpeed](https://modenc.renegadeprojects.com/BuildSpeed)). Cost sets time, so no per-unit time table is needed.

## Abilities and player possibilities
- Two factions (Soviet, Allied); Yuri's Revenge adds a third, playable in skirmish only, with mind control, a psychic dominator and slave-labor miners ([Wikipedia](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2), [Wikipedia YR](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Yuri%27s_Revenge)).
- Soviet vehicles heavier but costlier and slower; Conscripts cheap to mass; Allies stronger late and at sea (same source).
- Superweapons: Allied weather control device and Chronosphere; Soviet nuclear missile and psychic devices; skirmish lets you disable them ([Wikipedia](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2)). Default recharge flag is 5 minutes ([ModEnc SuperWeaponTypes](https://modenc.renegadeprojects.com/SuperWeaponTypes)). Each superweapon building has a visible charge state ([ModEnc SuperWeapons](https://modenc.renegadeprojects.com/SuperWeapons)). Gives a global countdown for both sides.
- Yuri's Revenge additions: Robot Tanks immune to mind control, Battle Fortress that crushes vehicles, Battle Bunker, Siege Chopper, force shields (temporary invulnerability at a power cost), Industrial Plant (25% cheaper and faster vehicles, aircraft, ships) ([Wikipedia YR](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Yuri%27s_Revenge)).
- Commandos (Tanya, Boris) as named hero units ([Wikipedia C&C](https://en.wikipedia.org/wiki/Command_%26_Conquer)). Spies can steal money from Allied-side players ([Wikipedia](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2)).
- Mastery ceiling: build-order speed, power management, defending against crush/engineer/spy tricks, superweapon timing (recall).

## Progression and balancing
- Damage = weapon Damage x Verses[armor]. RA2/YR armor types: none, flak, plate, light, medium, heavy, wood, steel, concrete, special_1, special_2. ModEnc's example Verses line is 10/15/20/30/35/40/50/55/60/70/90 percent in that order ([ModEnc Verses](https://modenc.renegadeprojects.com/Verses), [Armor](https://modenc.renegadeprojects.com/Armor)). The page states this is an example, not the shipped table. A Verses of 0% means the unit will not target that armor at all; 1% means it will not auto-acquire but still obeys orders.
- Veteran promotion: a unit promotes when it destroys enemy value exceeding its own cost times VeteranRatio; RA2/YR default is 3 (Tiberian Sun 10, Firestorm 5) ([ModEnc VeteranRatio](https://modenc.renegadeprojects.com/VeteranRatio)). Two levels, veteran then elite; elite can swap to upgraded weapons ([ModEnc Veterancy](https://modenc.renegadeprojects.com/Veterancy)). Value-based promotion rewards cost-efficient trades.
- Production speed: MultipleFactory is a cumulative multiplier; at 0.8, one factory gives rate 1.0, two 0.8, three 0.64, four 0.512 ([ModEnc MultipleFactory](https://modenc.renegadeprojects.com/MultipleFactory)). Low power: build-speed penalty equals power shortage times LowPowerPenaltyModifier (default 1; a 30% shortage with modifier 2 gives 60%) ([ModEnc](https://modenc.renegadeprojects.com/LowPowerPenaltyModifier)).
- Economy cap: ore refined by Harvesters; sell-back and oil derricks give side income (recall exact numbers).
- Player curve: Yuri's Revenge notes Psychic Dominator is comparable in power to weather control and nukes ([Wikipedia YR](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Yuri%27s_Revenge)).

## Story and quest design
- Allied and Soviet campaigns of 12 missions each plus a two-mission Boot Camp tutorial; alternate endings rather than a single story; the Soviet campaign ends with Yuri surviving to set up the expansion ([Wikipedia](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2)).
- Full-motion video briefings and mid-game cutscenes with a known cast (Ray Wise, Udo Kier, Kari Wuhrer, Barry Corbin) carry the story ([Wikipedia](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2)); series tone is camp, parallel faction campaigns around one storyline ([Wikipedia C&C](https://en.wikipedia.org/wiki/Command_%26_Conquer)).
- Yuri's Revenge: two campaigns of seven missions; Allied time-machine plot; Yuri ends up eaten by a Tyrannosaurus Rex ([Wikipedia YR](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Yuri%27s_Revenge)).
- Mission objectives are mostly base-assault, commando infiltration and defend-the-thing (recall).

## Enemy and opponent intelligence
- The AI uses an IQ ladder: human 0, campaign AI defaults to 1, skirmish AI up to the MaxIQLevels value (5). Behaviours unlock per IQ: 1 repair/sell damaged buildings; 2 guard-area, scatter, auto-crush, replace harvesters; 3 weigh transport contents when targeting, replace aircraft; 4 fire superweapons; 5 run production and deploy MCVs (YR example values) ([ModEnc IQ](https://modenc.renegadeprojects.com/IQ)). The table default differs, so verify per build.
- Takeaway: difficulty is a stack of capabilities switched on, not a stat bonus. The AI's skirmish difficulty tiers also add resource and speed handicaps (recall).
- Team and attack-wave scripting (taskforces, scripts) live in AI ini files (recall; the fetched ModEnc AIGeneral page was not found).

## Feel
- Sidebar build interface with queues and a rally of icons; EVA voice announces events (recall; EVA announcement tied to the first available superweapon per [ModEnc](https://modenc.renegadeprojects.com/SuperWeapons)).
- Camp readability: strongly stereotyped silhouettes (conscript, Tesla trooper) and bright faction colour (recall).
- Construction slows rather than hard-fails on low funds, a forgiving rule ([Wikipedia](https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2)).
- Two-CD box allowed a friend to play with one purchase; multiplayer was a core selling point ([Wikipedia C&C](https://en.wikipedia.org/wiki/Command_%26_Conquer)).

## Primitives to steal
- **Cost-Is-Time Build Rule**: build minutes = cost/1000 x global speed; one knob retunes the pace of the whole game. Not suited when units need bespoke timing.
- **Value-Ratio Promotion**: units promote after killing VeteranRatio (3) times their own cost. Rewards efficient trades and protects cheap throwaways. Avoid if kills are not cost-comparable.
- **Armor-Class Verses Matrix**: one row of percentages per weapon, indexed by armor class; 0% blocks auto-target, 1% keeps manual attack. Data-driven counters and an obvious tuning surface.
- **Capability-Gated IQ**: AI skill as a threshold ladder (repair, scatter, crush, superweapons, production). Easy to author, explain and tune; players feel a smarter enemy without hidden stat cheats.
- **Power-Shortage Penalty**: production slows by shortage x modifier instead of stopping; players degrade gracefully.
- **Global Superweapon Clock**: 5-minute default recharge with visible charge and EVA announcement. Gives a shared deadline; avoid when it makes early game irrelevant.

## What the designers said
- Louis Castle (Westwood) said the company recognized early that it took a team of people to make great products ([Wikipedia Westwood](https://en.wikipedia.org/wiki/Westwood_Studios)). It is a company-level quote, not specific to Red Alert 2.
- Later statements by the original creators describe the Red Alert setting as a parallel universe from time-travel experiments ([Wikipedia C&C](https://en.wikipedia.org/wiki/Command_%26_Conquer)).
- No dedicated Red Alert 2 designer interviews were reachable in this pass.

## Sources
- https://en.wikipedia.org/wiki/Command_%26_Conquer:_Red_Alert_2
- https://en.wikipedia.org/wiki/Command_%26_Conquer:_Yuri%27s_Revenge
- https://en.wikipedia.org/wiki/Command_%26_Conquer
- https://en.wikipedia.org/wiki/Westwood_Studios
- https://modenc.renegadeprojects.com/Verses (also Armor, SuperWeapons, SuperWeaponTypes, IQ, BuildSpeed, Veterancy, VeteranRatio, VeteranCombat, MultipleFactory, LowPowerPenaltyModifier, Ore)
