# Age of Empires II (1999, Ensemble Studios)

Research note: the web search tool was exhausted for this lane, so sources are limited to pages that could be fetched directly (Wikipedia, Liquipedia raw wikitext, the official site). Design-intent material (talks, postmortems) could not be reached; those gaps are marked (recall) or left empty rather than invented.

## Core loop and session shape
- Gather food/wood/gold/stone with villagers, drop off at Town Center, mill, lumber camp or mining camp, spend on villagers, buildings and military, then advance through four ages (Dark, Feudal, Castle, Imperial) ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).
- Resources are finite: trees do not regrow and no new resources appear later (stated for the first game, same engine family) ([Wikipedia AoE1](https://en.wikipedia.org/wiki/Age_of_Empires_(video_game))). This forces expansion and map control.
- Win conditions: conquest, hold a Wonder for a countdown, or hold all relics for a timer ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)). Wonder costs 1,000 wood, 1,000 gold and 1,000 stone ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Wonder&action=raw)). These give a clock against turtling.
- Session: a ranked game is roughly 20-40 minutes (recall). Dark/Feudal is an economy race; Castle/Imperial is army composition and tech.
- Population cap runs 25-200 in steps of 25 via houses, Castles, Town Centers ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)); a Town Center gives 5 pop ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Town_Center&action=raw)).

## Abilities and player possibilities
- Verbs: gather, build, train, research, garrison, ring the town bell, convert (monks), trade, scout, siege. The idle-villager button was a quality-of-life addition ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).
- Build space: 13 civilizations originally (35 in the Definitive Edition) ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II), [official site](https://www.ageofempires.com/games/aoeii/)), each with one or two unique units and a team bonus. Unit availability differs: Knight exists for 31 of 35 civs ([Liquipedia Knight](https://liquipedia.net/ageofempires/index.php?title=Knight&action=raw)).
- Resource sinks that shape choice: Loom (50 gold, 25 s) gives villagers +15 HP and +1 normal/+2 pierce armor ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Loom&action=raw)); farms cost 60 wood and hold 175 food ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Farm&action=raw)).
- Garrisoning: units in Town Centers, Castles, towers add arrows ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)); Town Center attack 5 pierce, range 6, 2400 HP, garrison 15 ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Town_Center&action=raw)).
- Monks: 100 gold, convert units at range 9, heal at range 4, rest 1:02 after a conversion, cannot convert Heroes or siege rams/trebuchets (without Redemption) ([Liquipedia Monk](https://liquipedia.net/ageofempires/index.php?title=Monk&action=raw)). A high-variance swing verb that creates its own counters (light cavalry, ranged).
- Mastery ceiling: villager production never idles, scouting, boar luring, micro of ranged units and monk dodging (recall).

## Progression and balancing
- Age costs (base, civ modifiers apply) ([Feudal](https://liquipedia.net/ageofempires/index.php?title=Feudal_Age&action=raw), [Castle](https://liquipedia.net/ageofempires/index.php?title=Castle_Age&action=raw), [Imperial](https://liquipedia.net/ageofempires/index.php?title=Imperial_Age&action=raw)):

| Age | Cost | Research time | Building requirement |
|---|---|---|---|
| Feudal | 500 food | 2:10 | any two of Barracks, Dock, Lumber Camp, Mill, Mining Camp |
| Castle | 800 food, 200 gold | 2:40 | two of Archery Range, Blacksmith, Market, Stable |
| Imperial | 1000 food, 800 gold | 3:10 | a Castle, or two of Monastery, Siege Workshop, University |

- Gold first appears as a gate at the Castle step and total cost rises from 500 to 1,000 to 1,800 resources; the player pays by pausing villager or unit spending (derived from the table).
- Villager: 50 food, 25 s train, 25 HP ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Villager&action=raw)). Continuous production across the first 10 minutes is the main skill gate (recall).
- Counter data points: Pikeman 35 food + 25 wood, 22 s, +22 vs cavalry ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Pikeman&action=raw)); Knight 60 food + 75 gold, 100 HP, 10 attack ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Knight&action=raw)); Scout Cavalry 80 food, +6 vs Monk ([Liquipedia](https://liquipedia.net/ageofempires/index.php?title=Scout_Cavalry&action=raw)). Infantry/archers/cavalry form a triangle; spearmen counter cavalry; monks and siege are off-triangle ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).
- Balance after launch: frequent patches in the Definitive Edition; critics argued DLC civs were often strong at release ([Wikipedia DE](https://en.wikipedia.org/wiki/Age_of_Empires_II:_Definitive_Edition)).
- Scale of production: about 50 full-time staff, under $10M, roughly two years instead of the planned one ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).

## Story and quest design
- Five historical campaigns (Wallace, Joan of Arc, Saladin, Genghis Khan, Barbarossa); Wallace is the tutorial, Saladin and Barbarossa hardest ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).
- Wallace and Joan control a named hero unit; the others use spirit-guide advisors who issue orders ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)). Reviewers praised shorter, focused scenarios.
- Triggers system in the scenario editor fired messages and actions on events; AI and triggers interacted in campaigns ([Genie Engine](https://en.wikipedia.org/wiki/Genie_Engine)). Story is delivered via objective text, narration and scripted reinforcements (recall).
- Unit voices use each civ's native language, which reviewers credited with atmosphere ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).

## Enemy and opponent intelligence
- The original game's AI was criticized as too easy because it did not cheat; the sequel built a stronger AI that still did not cheat, led by Mario Grimani ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II), [Genie Engine](https://en.wikipedia.org/wiki/Genie_Engine)). The scripting layer is exposed for modders (recall).
- Standard AI difficulty tiers include resource-bonus levels at the top (recall).
- The Definitive Edition ships three AIs (original, HD, new); the new one beat the old in a test ([Wikipedia DE](https://en.wikipedia.org/wiki/Age_of_Empires_II:_Definitive_Edition)).
- Pathfinding was redesigned after complaints about the first game ([Genie Engine](https://en.wikipedia.org/wiki/Genie_Engine)).

## Feel
- Isometric tile view, readable at the cost that units were sometimes hard to tell apart (AllGame, GameSpot, PC Zone per [Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).
- Audio: per-civ pre-game themes, in-game music blended across cultures ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).
- Original game criticized for heavy micromanagement from missing production queues ([Wikipedia AoE1](https://en.wikipedia.org/wiki/Age_of_Empires_(video_game))); the sequel added queues and idle-villager find (recall for queues).
- Town bell and garrison give a one-key panic response.

## Primitives to steal
- **Age-Gate Ladder**: pay a rising food/gold bill and build N prerequisite buildings to unlock the next tier. Works because the player trades economy for power on a known price list. Skip it when sessions are under 10 minutes.
- **Counter Triangle Plus Off-Triangle Specials**: three main unit classes in a cycle plus monks/siege that sit outside. Bonus-damage numbers (+22 spear vs cavalry) make the counter legible. Avoid when unit roles cannot be told apart on screen.
- **Never-Idle Production Gate**: a cheap unit (50 food, 25 s) whose continuous production is the economy. Skill is measurable, replays are teachable. Not for casual audiences without an idle-unit alert.
- **Asymmetric Civ Bonus Sheet**: one unique unit plus one team bonus per faction, shared base units. Cheap to author, huge replay value; risk is that late DLC power creep unbalances it.
- **Clock-Based Alternate Victory**: Wonder/relic timers that force a map fight against turtles.

## What the designers said
- Ensemble aimed for a stronger AI that "did not compromise by cheating" ([Wikipedia](https://en.wikipedia.org/wiki/Age_of_Empires_II)).
- The first game's designers leaned heavily on Civilization, with a plausible historical setting chosen to reach casual players ([Wikipedia AoE1](https://en.wikipedia.org/wiki/Age_of_Empires_(video_game))).

## Sources
- https://en.wikipedia.org/wiki/Age_of_Empires_II
- https://en.wikipedia.org/wiki/Age_of_Empires_II:_Definitive_Edition
- https://en.wikipedia.org/wiki/Age_of_Empires_(video_game)
- https://en.wikipedia.org/wiki/Genie_Engine
- https://en.wikipedia.org/wiki/Bruce_Shelley
- https://www.ageofempires.com/games/aoeii/
- https://liquipedia.net/ageofempires/index.php?title=Feudal_Age&action=raw (also Castle_Age, Imperial_Age, Villager, Farm, Town_Center, Knight, Monk, Pikeman, Loom, Wonder, Scout_Cavalry)
