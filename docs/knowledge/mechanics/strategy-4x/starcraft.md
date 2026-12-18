# StarCraft (1998, Blizzard Entertainment)

## Core loop and session shape
- Real-time economy-and-army loop: mine minerals and vespene gas, build supply, tech, produce, scout and fight. Two resources drive everything: minerals for all units/buildings, gas for advanced units [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)).
- Three asymmetric races (Terran, Protoss, Zerg), "balanced like chess" per producer Bill Roper; the original is credited with popularizing distinct, unequal sides in RTS [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)), [Series](https://en.wikipedia.org/wiki/StarCraft_(series)).
- Campaign: 30 missions, 10 per race, three episodes; Battle.net supports up to 8 players [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)).
- Session shape: ladder games last roughly 10-20 minutes (recall); the RTS rush trade-off is that a failed Zergling rush leaves the attacker with no army and a weak economy [RTS](https://en.wikipedia.org/wiki/Real-time_strategy).
- History: E3 1996 demo was panned as "Warcraft in space"; Blizzard rebuilt around three asymmetric species, and programmer Bob Fitch reworked the engine in two months to allow burrow and cloak [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)).

## Abilities and player possibilities
- Verbs: select, build, queue, rally, scout, control groups, hotkeys, cast spells, burrow, cloak (recall for hotkeys).
- Races differ by rules, not only stats: Protoss buildings need a pylon power grid, Zerg structures need creep, Terran buildings can lift off and fly; supply is represented differently (depots, pylons, overlords) [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)).
- Zerg production is centralised: larvae from hatcheries make most units; other structures provide tech; units are cheaper and faster to produce, favouring swarms [Zerg](https://en.wikipedia.org/wiki/Zerg).
- Brood War added seven units (burrow-attack Lurker, combat medics, Dark Archons from merged Dark Templar, an air-to-air unit per race) [Brood War](https://en.wikipedia.org/wiki/StarCraft:_Brood_War).
- Mastery ceiling: the pro scene sustained televised leagues for over a decade; Jaedong's Brood War ZvP win rate 71.25%, ZvZ called "one of the most volatile and luck based" matchups [Pro scene](https://en.wikipedia.org/wiki/Professional_StarCraft_competition).
- Critique: "only one player who can pay attention to one thing at a time" (Troy Dunniway); clickfest and production babysitting complaints [RTS](https://en.wikipedia.org/wiki/Real-time_strategy).
- Exact build orders, mining rates (about 8 worker-mine trips per minute, 2 workers per patch), supply cap 200: (recall).

## Progression and balancing
- No persistent progression in multiplayer; progression is within-match tech and upgrades (recall).
- Balance is by matchup, not by unit parity: Brood War adjusted costs and abilities to make early rushes less practical [Brood War](https://en.wikipedia.org/wiki/StarCraft:_Brood_War).
- Statistical honesty: for SC2, a 500-match pro study found only a slight Terran early-pressure edge (Wired 2013, as cited) [Series](https://en.wikipedia.org/wiki/StarCraft_(series)).
- Zerg larva timing is still a live balance lever decades later (10.7 to 9.5 seconds in a 2026 patch) [Zerg](https://en.wikipedia.org/wiki/Zerg).
- Sales: over 11 million by Feb 2009; about 4.5 million in South Korea by 2007; Metacritic 88 [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)).
- Damage types (concussive, explosive, normal) and unit sizes as counters: (recall).

## Story and quest design
- Three-act campaign: Terran (Mengsk/Raynor rebellion), Zerg (Kerrigan's rise), Protoss (civil war, the Overmind's defeat); each race's campaign introduces its units mission by mission [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)).
- Brood War producer Shane Dabiri aimed to make story more central to play through scripted events and tactical choices; missions are non-linear and harder [Brood War](https://en.wikipedia.org/wiki/StarCraft:_Brood_War).
- Mission objective variety (escort, defend, hero survival): (recall).

## Enemy and opponent intelligence
- Built-in AI scales in difficulty; the level editor offers four AI levels [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)).
- Brood War improved the AI; research ecosystem BWAPI shows only visible state by default and blocks user input to keep bots non-cheating [BWAPI](https://bwapi.github.io/).
- Bot competitions (AIIDE, CoG, SSCAIT) exist because the game has imperfect information, real time and a large action space [BWAPI](https://bwapi.github.io/), [SC2LE paper](https://arxiv.org/abs/1708.04782).
- Fog of war is the opponent's strongest weapon against humans; scouting is a core verb.

## Feel
- Isometric pre-rendered sprites, readable silhouettes per race; Blizzard stressed that each race had to stay readable from overhead and reworked Zerg art [Zerg](https://en.wikipedia.org/wiki/Zerg), [Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game)).
- Responsiveness: unit acknowledgements and click-to-order latency are the genre baseline (recall).
- Spectatorship: televised Korean leagues (Ongamenet, MBCGame), team sponsors (Samsung, SK Telecom, KT), BoxeR's fan club over half a million; Barcraft gatherings [Pro scene](https://en.wikipedia.org/wiki/Professional_StarCraft_competition), [Brood War](https://en.wikipedia.org/wiki/StarCraft:_Brood_War).

## Primitives to steal
- **Asymmetric Rule-Set Factions** - give each side a different construction rule (power grid, creep, liftoff) rather than a stat reskin. Why: identity and counterplay come from rules. Cost: balance matrix grows with the square of factions. Avoid with fewer than three sides and a tiny team.
- **Two-Resource Split** - one universal currency plus a gated rare one (minerals/gas). Why: forces map control and tech timing. Not for games without territory.
- **Supply Cap as Pacing** - supply structures differ per race but all cap army size. Why: bounds snowball and makes build timing readable. Avoid if unit count is meant to be unbounded.
- **Rush-Risk Contract** - an early all-in that wins fast but leaves a weak economy if it fails. Why: gives scouting and defence value. Needs a counter available by design (RTS article).
- **Hidden-Information Scouting Verb** - fog of war with burrow/cloak. Why: bluffs and information play. Avoid in games with sub-minute matches.
- **Spectator-First Readability** - distinct silhouettes and palette per faction. Why: televised play. Not for abstract UIs.

## What the designers said
- Bill Roper compared balancing the three races to chess ([Wikipedia](https://en.wikipedia.org/wiki/StarCraft_(video_game))).
- Chris Taylor argued RTS "should have been called Real-Time Tactics with a dash of strategy" while Troy Goodfellow replied the genre's shared strategy is "produce faster than you consume" ([RTS](https://en.wikipedia.org/wiki/Real-time_strategy)); not from StarCraft's team.
- First-person StarCraft design talks were not fetchable in this session.

## Sources
- https://en.wikipedia.org/wiki/StarCraft_(video_game)
- https://en.wikipedia.org/wiki/StarCraft:_Brood_War
- https://en.wikipedia.org/wiki/StarCraft_(series)
- https://en.wikipedia.org/wiki/Professional_StarCraft_competition
- https://en.wikipedia.org/wiki/Real-time_strategy
- https://en.wikipedia.org/wiki/Zerg
- https://bwapi.github.io/
- https://arxiv.org/abs/1708.04782
- https://en.wikipedia.org/wiki/AlphaStar_(software)
