# OGame (2002, Gameforge)
> Deep pass 2026-12-18. Rules and numbers come from the open-source fan reimplementation lanedirt/OGameX (PHP), cross-read with Wikipedia; OGameX is not Gameforge code, so treat constants as "matches live OGame as reimplemented". (recall) marks unverified memory.

## Core loop and session shape
- Browser space MMO on "universes" of up to nine galaxies; each player starts with one planet at random coordinates ([Wikipedia](https://en.wikipedia.org/wiki/OGame)).
- Resources: metal, crystal, deuterium (mines), energy (solar plant, satellites, fusion); dark matter is the premium currency ([Wikipedia](https://en.wikipedia.org/wiki/OGame)).
- Session: queue mine/research/ship, send fleets with a flight time, return to read battle reports; the real play is timing fleet-saves and raids against sleeping players (recall).
- Launched 3 October 2002; PHP and AJAX; still in active development with Lifeforms added later ([Wikipedia](https://en.wikipedia.org/wiki/OGame)).

## Abilities and player possibilities
- Verbs: build, research, build ships/defence, attack, espionage, transport, recycle debris, colonise, expedition, ACS (allied joint attack), moon jump gate, sensor phalanx ([Wikipedia](https://en.wikipedia.org/wiki/OGame)).
- Ship roster has explicit rapid-fire counters. Example stats (structure, shield, attack): Light Fighter 4,000/10/50, Cruiser 27,000/50/400, Battleship 60,000/200/1,000, Deathstar 9,000,000/50,000/200,000 ([MilitaryShipObjects.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameObjects/MilitaryShipObjects.php)). Costs (metal/crystal/deuterium): LF 3000/1000/0, Cruiser 20000/7000/2000, BS 45000/15000/0, DS 5M/4M/1M.
- Rapid fire: Cruiser vs Light Fighter 6, vs Rocket Launcher 10; Deathstar vs Light Fighter 200, vs Cruiser 33, vs Battleship 30, vs Destroyer 5 ([MilitaryShipObjects.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameObjects/MilitaryShipObjects.php)).
- Expedition: a gamble verb with weighted outcomes (resources, ships, dark matter, delay, speed-up, nothing, pirates, aliens, merchant, black hole = total fleet loss) ([ExpeditionMission.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/ExpeditionMission.php)).

## Progression and balancing
- Mine formulas (level L): metal 30 x L x 1.1^L per hour, crystal 20 x L x 1.1^L, deuterium 10 x L x 1.1^L x (1.44 - 0.004 x avg temperature); energy use 10 x L x 1.1^L for metal and crystal mines, 20 x L x 1.1^L for deuterium; solar plant 20 x L x 1.1^L ([BuildingObjects.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameObjects/BuildingObjects.php)).
- Cost multipliers per level: metal mine 60/15 base x1.5, crystal mine 48/24 x1.6, deuterium 225/75 x1.5, solar 75/30 x1.5, fusion 900/360/180 x1.8 (requires deuterium synth 5 and energy tech 3); fusion energy 30 x L x (1.05 + 0.01 x energy tech)^L ([BuildingObjects.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameObjects/BuildingObjects.php)). Cost grows 1.5^L while output grows ~1.1^L x L: marginal returns shrink, forcing expansion and raiding.
- Combat: at most 6 rounds; both sides fire simultaneously within a round; each shot picks a random enemy unit; shot below 1% of target's shield is bounced; shields absorb first and regenerate each round; a unit below 70% hull explodes with probability 1 - hull/maxHull; rapid fire gives an extra shot at a random target until a roll fails ([PhpBattleEngine.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/PhpBattleEngine.php), [BattleUnit.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/Models/BattleUnit.php)).
- After battle: each destroyed defence unit has a 70% default chance of being repaired; shield domes cap at 1 repaired ([DefenseRepairService.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/Services/DefenseRepairService.php)). Loot is up to 50% of the defender's stock split evenly over three resources, limited by cargo ([LootService.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/Services/LootService.php)).
- Expedition caps scale with the rank-1 player's score: max find 40,000 under 10,000 points up to 5,000,000 at 100,000,000; actual base is a random 10 to 100 percent; delay multiplier 2x 89%, 3x 10%, 5x 1%; find variants 89% normal, 10% rare (2-3x), 1% exceptional (5-10x) ([ExpeditionMission.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/ExpeditionMission.php)). A catch-up cap tied to the leader is a notable design lever.

## Story and quest design
- No authored story; narrative is player politics and the highscore. Alliances coordinate attacks and share resources ([Wikipedia](https://en.wikipedia.org/wiki/OGame)).
- Expedition messages are the only authored micro-stories (pirates, aliens, merchant, lost fleet); each outcome has its own message class ([OGameX repo tree](https://api.github.com/repos/lanedirt/OGameX/git/trees/main?recursive=1)).
- Moons form from large debris fields, with higher odds for bigger fields ([Wikipedia](https://en.wikipedia.org/wiki/OGame)): a rare reward from destruction.

## Enemy and opponent intelligence
- Opponents are humans; no tactical AI. Battle resolution is automatic on arrival, so the "intelligence" is scouting (espionage probes), timing and fleet-saving.
- The Hamill Manoeuvre is an easter-egg rule: with a Light Fighter attacking a Deathstar, a die roll (configurable chance) can remove one Deathstar before round 1 ([PhpBattleEngine.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/PhpBattleEngine.php)). Tactical retreat and defence repair are separate services in the engine.
- Expedition enemy chance can be reduced for a class: Discoverer halves pirate/alien weight ([ExpeditionMission.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/ExpeditionMission.php)).

## Feel
- Everything is a number and a timer; battle reports are the feedback screen. Debris fields give a visible harvest after fights.
- Rapid fire makes counter relationships legible from a table; random target selection makes outcomes statistical, so large armies behave predictably.

## Primitives to steal
- **Cost-Grows-Faster-Than-Yield Mines**: cost x1.5-1.6 per level vs. yield L x 1.1^L. Why: natural plateau that pushes players to expand or raid instead of turtling. Not for games where the economy is meant to feel endless.
- **Rapid-Fire Counter Table**: per-ship-pair repeat-shot chances (probe/satellite 5, Cruiser vs LF 6, DS vs LF 200). Why: counters expressed as one data table; balance by editing numbers. Avoid if matchups must be player-discoverable without tables.
- **Salvage Loop (Debris + Defence Repair)**: 70% defence rebuild, debris harvest, moons from big fights. Why: losses stay bearable and destruction produces a reward. Not for hardcore permadeath.
- **Leader-Scaled Reward Cap**: expedition maximum depends on the rank-1 score bracket. Why: reward ceilings track the economy without manual retuning. Not when the leader can be manipulated cheaply.
- **Weighted Gamble Verb**: 10 outcomes with variant tiers (89/10/1). Why: a risk/reward action with a long tail of rare wins. Not when failure is unrecoverable (black hole destroys the fleet, softened by probability).
- **Bounce Threshold**: shots under 1% of shield do nothing. Why: makes shields meaningful and prevents swarm of weak units from grinding everything. Not in games with chip-damage fantasies.

## What the designers said
- No designer interviews were found in this pass; Wikipedia's article carries no quotes ([Wikipedia](https://en.wikipedia.org/wiki/OGame)).
- The OGameX code comments are the closest reasoning: loot "max 50% of the resources are stolen" and hull explosion applies "when hull integrity is below 70%" ([LootService.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/Services/LootService.php), [BattleUnit.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/Models/BattleUnit.php)). These are the reimplementer's words, not Gameforge's.

## Sources
- [Wikipedia OGame](https://en.wikipedia.org/wiki/OGame)
- [OGameX PhpBattleEngine.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/PhpBattleEngine.php), [BattleUnit.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/Models/BattleUnit.php)
- [OGameX MilitaryShipObjects.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameObjects/MilitaryShipObjects.php), [BuildingObjects.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameObjects/BuildingObjects.php)
- [OGameX ExpeditionMission.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/ExpeditionMission.php), [DefenseRepairService.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/Services/DefenseRepairService.php), [LootService.php](https://raw.githubusercontent.com/lanedirt/OGameX/main/app/GameMissions/BattleEngine/Services/LootService.php)
- [OGameX repo tree](https://api.github.com/repos/lanedirt/OGameX/git/trees/main?recursive=1)
