# Master of Orion II: Battle at Antares (1996, Simtex / MicroProse)
> Deep pass 2026-12-18. Evidence is thin: Wikipedia (MoO2, MoO1, 4X) plus data tables from the open-source reimplementation mimi1vx/openmoo2. No GDC talks or designer interviews could be fetched; strategy wikis were blocked. Roughly a third of claims are (recall) and must be checked against a MoO2 wiki before hard-coding.

## Core loop and session shape
- Turn-based 4X; win by conquering everyone, by being elected supreme leader (two-thirds of votes, weighted by population), or by assaulting the Antaran homeworld through a Dimensional Portal ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)).
- Colonies split output with sliders (ships, defence, factories, ecology, research) in MoO1; MoO2 uses per-colony worker roles farmer/scientist/worker (role ids in the data: farmer 0x02, scientist 0x03, worker 0x82) ([MoO1 Wikipedia](https://en.wikipedia.org/wiki/Master_of_Orion), [constants](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_game_constants.py)).
- A star system holds up to five colonizable planets; a single hostile warship can blockade a system, halving farming and industry ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)). Session = 100-300 turns (recall).

## Abilities and player possibilities
- Race design: 13 predefined races (3 new vs MoO1) plus custom race creation with 10 starting "picks"; disadvantages add picks but are capped at 10 picks' worth ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)). The "creative" trait was criticised as overpowered.
- Governments: Dictatorship, Democracy, Unification, Feudalism, each upgradable once through research (Feudal 2, Imperium, Democracy 2, Galactic Unification in data); Dictatorship has -20% morale in the data ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares), [governments](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_governments.py)). Unification multiplies farming by 150% ([formulas](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/formulas.py)).
- Ship design: five design slots, hull sizes small to doomstar (0-5 in data), ship turning and marine boarding, planet-destroying tech ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares), [ships](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_ships.py)). Command points limit early fleet size, tied to starbases and communications tech.
- Buildings (48 in data) give flat role bonuses: Research Lab +1 scientist +5 research; Autolab +30 research; Supercomputer +2 scientist +10 research; Automated Factory +1 worker +5 industry; Deep Core Mine +3 worker +15 industry; Hydroponic Farm +2 food, Subterranean Farms +4; Pleasure Dome +30% morale ([buildings](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_buildings.py)).
- Leaders (officers) and spies are extra verbs (data has officer, spy network, space academy) ([tech constants](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_game_constants.py)).

## Progression and balancing
- Research: 8 fields (construction, power, chemistry, sociology, computers, biology, physics, force fields), 80 techs in the legacy table, cost from 50 RP (Chemistry, Electronics, Physics, Nuclear Fission) through 650 (Robotics, Advanced Chemistry), 7,500 (Planetoid Construction), 15,000 (Temporal Fields) to 25,000 for the 8 terminal techs ([research](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_research.py)). Tiered techs must be unlocked in order ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)). Cost step roughly 5x per tier in early chains (Chemistry 50 to 250 to 650 to 1,150 shows irregular steps).
- Farming base per colonist by terrain: Toxic/Radiated/Barren 0, Desert/Tundra/Ocean/Swamp 2, Arid 4, Terran 4, Gaia 6 (planet_bases = [0,0,0,2,2,2,2,4,4,6]); aquatic races treat Ocean/Terran as Gaia and Tundra/Swamp as Terran; colony farming = sum(base + racial bonus)/2 ([formulas](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/formulas.py)). Mineral levels: ultra-poor, poor, abundant, rich, ultra-rich ([constants](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_game_constants.py)).
- Food must balance population; tech trades, spying and conquest are alternate ways to get techs ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)).
- Reception flagged balance issues: unbalanced races and an interface hiding key information ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)). Tech lead generally decides battles over tactics ([4X Wikipedia](https://en.wikipedia.org/wiki/4X)).
- Difficulty is chosen at setup by opponent level, galaxy size and number of AIs (MoO1 rules, [Wikipedia MoO1](https://en.wikipedia.org/wiki/Master_of_Orion)); the exact AI bonuses per level are (recall) unverified.

## Story and quest design
- Minimal authored story: the Antarans are the endgame threat and a victory route; random events (can be disabled in multiplayer) provide small beats ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)). Orion in MoO1 is guarded by a powerful warship ([Wikipedia MoO1](https://en.wikipedia.org/wiki/Master_of_Orion)).
- Narrative arises from race identity and diplomacy; custom race picks are the "character creation". Council votes (supreme leader election) act as the political climax.
- Leader hiring offers and treaties are choice-and-consequence in miniature (recall).

## Enemy and opponent intelligence
- MoO1 AI: each AI race has a ruler personality and objective (xenophobic expansionist, pacifistic technologist); militarists build large fleets, ecologists focus on pollution and terraforming; the AI remembers broken treaties and refuses alliances with treaty-breakers; rulers can be overthrown via revolts spies provoke ([Wikipedia MoO1](https://en.wikipedia.org/wiki/Master_of_Orion)). MoO2 keeps personality-driven AI (recall).
- Diplomacy is deeper than ally/enemy; treaties, tech trading, spy accusations (recall).
- AI cheats on higher difficulties through production and research bonuses (recall); battles are resolved with tactical combat or auto-resolve.

## Feel
- Tactical combat is turn-based on a grid with ship facing and weapon arcs ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)). Interface criticised: key information hard to reach, slow CD loading, "clunky" Mac port ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)).
- Praise for replay value from galaxies, races and options; GameSpot said micromanagement pleases veterans but may confuse novices. Won the 1996 Origins Award; PC Gamer UK ranked it 39th best PC game in 1997.

## Primitives to steal
- **Pick-Budget Race Builder**: 10 picks to spend, disadvantages refund up to a cap of 10. Why: a symmetric-feeling budget produces asymmetric factions and huge replay value. Not when one trait dominates (Creative did); needs a balance sim.
- **Role Slider Colony**: each colonist is farmer/scientist/worker, food must balance. Why: one decision per pop that couples economy, science and defence. Not for games where population is abstract.
- **Tiered Tech With Choice Pressure**: 8 fields, techs from 50 to 25,000 RP in ordered tiers; you cannot research everything. Why: forces specialisation and trade/spying. Avoid when costs are opaque.
- **Flat-Bonus Building Ladder**: Research Lab +5, Autolab +30, Supercomputer +10... giving legible increments. Why: easy to balance and read. Not for continuous scaling economies.
- **Blockade Halving**: a lone hostile warship halves farming and industry in a system. Why: a cheap, readable way to make fleets matter without conquering. Avoid in games where a single unit can be cheesed.
- **Multiple Victory Routes**: conquest, council vote (two-thirds population-weighted), Antaran assault. Why: gives losing players non-military goals. Not when you want a single clear scoreboard.

## What the designers said
- No direct designer statements were retrievable; Wikipedia credits Steve Barcia (lead designer) and Ken Burd (lead programmer) and states Simtex added predefined races, custom races, multiplayer and better art to address criticism of MoO1 ([Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares)).
- Alan Emrich, who coined "4X", praised the original as "the best that galactic conquest can offer" and gave it an "XXXX" rating in 1993 ([4X Wikipedia](https://en.wikipedia.org/wiki/4X), [MoO1 Wikipedia](https://en.wikipedia.org/wiki/Master_of_Orion)).
- Stellaris's director named MoO2 as an influence for its exploration and expansion focus ([Stellaris Wikipedia](https://en.wikipedia.org/wiki/Stellaris_(video_game))).

## Sources
- [Wikipedia MoO2](https://en.wikipedia.org/wiki/Master_of_Orion_II:_Battle_at_Antares), [Wikipedia MoO1](https://en.wikipedia.org/wiki/Master_of_Orion), [Wikipedia 4X](https://en.wikipedia.org/wiki/4X), [Wikipedia Stellaris](https://en.wikipedia.org/wiki/Stellaris_(video_game))
- openmoo2: [formulas.py](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/formulas.py), [_governments.py](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_governments.py), [_game_constants.py](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_game_constants.py), [_buildings.py](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_buildings.py), [_research.py](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_research.py), [_ships.py](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/oldmess/_ships.py), [probabilities.py](https://raw.githubusercontent.com/mimi1vx/openmoo2/master/openmoo2/probabilities.py), [openorion2 README](https://raw.githubusercontent.com/nextghost/openorion2/master/README.md)
