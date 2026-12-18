# Civilization IV (2005, Firaxis Games)

## Core loop and session shape
- Found cities, work tiles, research, trade, fight; five victory conditions (conquest, diplomatic, tech/space, cultural, score) and 34 civilizations [Wikipedia](https://en.wikipedia.org/wiki/Civilization_IV), [Series](https://en.wikipedia.org/wiki/Civilization_(series)).
- Soren Johnson was sole lead designer and wrote the AI himself; engine built from scratch with Gamebryo help; he recruited fans to playtest before release [Soren Johnson](https://en.wikipedia.org/wiki/Soren_Johnson), [Wikipedia](https://en.wikipedia.org/wiki/Civilization_IV).
- Series formula: roughly one third old, one third improved, one third new per release [Series](https://en.wikipedia.org/wiki/Civilization_(series)).
- Session shape: hours-long games; Beyond the Sword adds "Advanced Start" with no war declarations for the first 10 turns [BtS](https://en.wikipedia.org/wiki/Civilization_IV:_Beyond_the_Sword).
- Speed settings multiply tech costs (epic 1.5) [Tech](https://civfanatics.com/civ4/strategy/game-mechanics/technology-research-explained/).

## Abilities and player possibilities
- Verbs: found/work cities (citizen on a tile or specialist), build worker improvements, whip (sacrifice population for production), draft, trade techs, found/spread religions, set 5 civics, launch great people, fight with promotions.
- Five civic categories (Government, Legal, Labor, Economy, Religion), each with four upkeep levels; upkeep scales with population and city count and varies by category offset [Civic upkeep](https://civfanatics.com/civ4/strategy/game-mechanics/civic-upkeep-explained/).
- Seven religions, each founded by the first civ to a tech; spread by missionaries or trade routes; all seven give the same kinds of bonuses, so choice is political, not numeric [Wikipedia](https://en.wikipedia.org/wiki/Civilization_IV).
- Great People (engineers, scientists, generals) come from specialists, wonders, victories; can be killed before use [Wikipedia](https://en.wikipedia.org/wiki/Civilization_IV).
- BtS adds seven corporations (need a Great Person, a tech and resources; spread by Executives, charge maintenance), an espionage slider with Great Spies, 100+ random events and quest events, 11 scenarios [BtS](https://en.wikipedia.org/wiki/Civilization_IV:_Beyond_the_Sword).
- Whipping and drafting are risk/reward verbs: whip costs 1 unhappiness for 10 turns, draft costs 3 unhappiness for 10 turns [Happiness](https://civfanatics.com/civ4/strategy/empire-management/ways-into-happiness/).
- Mastery ceiling is high: community guides cover specialist economy, deity-level one-city challenges and multiple-difficulty strategy [CivFanatics index](https://www.civfanatics.com/civ4/strategy/).

## Progression and balancing
- Growth cost (epic speed) 33 food for size 1 to 2, then +3 per size; 20 to 21 needs 90 food [City growth](https://civfanatics.com/civ4/strategy/game-mechanics/city-growth/). A second article lists food needed as 20 + 2 x size (22 at size 1 ... 44 at size 12), likely normal speed [Growth/whipping](https://civfanatics.com/civ4/strategy/game-mechanics/the-inner-mechanics-of-food-growth-granary-and-whipping/).
- Each citizen eats 2 food; city centre tile gives about 2F/1P/1C free. +5 food surplus with granary (or +6 without) is the efficiency threshold [City growth](https://civfanatics.com/civ4/strategy/game-mechanics/city-growth/).
- Whipping removes population but not stored food; granary keeps 50% of the required food [Growth/whipping](https://civfanatics.com/civ4/strategy/game-mechanics/the-inner-mechanics-of-food-growth-granary-and-whipping/).
- Happiness: base happy limit falls with difficulty: 6 (Settler/Chieftain), 5 (Warlord/Noble), 4 (Prince/Monarch), 3 (Emperor/Immortal/Deity). Unhappy citizens eat but do not work; 1 unhappy per population point [Happiness](https://civfanatics.com/civ4/strategy/empire-management/ways-into-happiness/).
- Unhappiness sources: population, no garrison at size 3+, whipping, drafting, war weariness, captured cities, attacking co-religionists [Happiness](https://civfanatics.com/civ4/strategy/empire-management/ways-into-happiness/).
- Tech cost = base x (difficulty modifier + 0.5 x teammates), then x map modifier (standard 1.4), then x speed modifier, each floored; example Code of Laws 350 base on monarch (1.15) epic gives 1210 beakers [Tech](https://civfanatics.com/civ4/strategy/game-mechanics/technology-research-explained/).
- Catch-up: beakers per turn multiplied by 1 + 0.30 x (known civs with the tech / civs that started); trailing civs research faster. Building multipliers are additive (library + university 1.5x, not 1.5625x) [Tech](https://civfanatics.com/civ4/strategy/game-mechanics/technology-research-explained/).
- Combat: attacker wins a round with probability R/(1+R), R = A/D; damage per hit floor(20 x (3A+D)/(3D+A)), between 6 and 60 on a 100 HP unit; attacker bonuses subtract from defender bonuses [Combat](https://civfanatics.com/civ4/strategy/game-mechanics/combat-explained/).
- Win odds jump points: R > 1.8 gives 99%+, R = 1.25-1.38 gives 75-80%, R = 1.0 gives 50% [Combat](https://civfanatics.com/civ4/strategy/game-mechanics/combat-explained/). Strength scales with remaining HP, so damaged units are weaker.
- Siege collateral damage hits up to 5-7 stacked units depending on unit; damage is half of normal [Combat](https://civfanatics.com/civ4/strategy/game-mechanics/combat-explained/).
- AI civic upkeep modifier by difficulty: Deity 0.6, Immortal 0.8, Emperor 0.85, Monarch 0.9, Prince 0.95 (so the AI cheats via discounts) [Civic upkeep](https://civfanatics.com/civ4/strategy/game-mechanics/civic-upkeep-explained/).
- Reception: Metacritic 94, over 3 million sold by March 2008 [Wikipedia](https://en.wikipedia.org/wiki/Civilization_IV).

## Story and quest design
- Sandbox with no authored plot; story is emergent from religions, wars and wonders; BtS adds quest-style random events and 11 scenarios (fan-made ones praised) [BtS](https://en.wikipedia.org/wiki/Civilization_IV:_Beyond_the_Sword).
- Random events: tsunamis, floods, earthquakes, citizen demands, discoveries, diplomatic marriages [BtS](https://en.wikipedia.org/wiki/Civilization_IV:_Beyond_the_Sword).
- The SDK (April 2006) and open source let mods such as Fall from Heaven and Rhye's and Fall of Civilization become shipped scenarios [Wikipedia](https://en.wikipedia.org/wiki/Civilization_IV), [BtS](https://en.wikipedia.org/wiki/Civilization_IV:_Beyond_the_Sword).

## Enemy and opponent intelligence
- Johnson's GDC 2008 talk "Playing to Lose" frames AI design as the gap between "good" and "fun" AI [Designer Notes](https://www.designer-notes.com/game-developer-columns/playing-to-lose-ai-and-civilization). Transcript not available; claims beyond that are (recall).
- Leaders have personalities and a listed attitude toward the player; per player guides AI expands fast, "forgets" attacks on friends over time, gives techs for gold when pleased, and cannot balance war and research [Peacemonger guide](https://civfanatics.com/civ4/strategy/peacemonger/julius-space-cadet-or-do-ais-dream-of-electric-sheep/). These are player observations, not designer statements.
- Religion shapes diplomacy: sharing the state religion improves relations; Mercantilism angers AI [Peacemonger guide](https://civfanatics.com/civ4/strategy/peacemonger/julius-space-cadet-or-do-ais-dream-of-electric-sheep/).
- Catching AI spies severely damages relations and can block diplomatic victory [BtS](https://en.wikipedia.org/wiki/Civilization_IV:_Beyond_the_Sword).
- Higher difficulties give the AI more economy rather than smarter play; players report needing about 8 cities and early defence on Deity (4-5 archers after the first worker) [Emperor+ guide](https://civfanatics.com/civ4/strategy/empire-management/bts-a-guide-for-higher-difficulties-for-standard-speed-and-maps-emperor/).
- Press praised the AI: IGN "much more intelligent than Civ III" [Wikipedia](https://en.wikipedia.org/wiki/Civilization_IV).

## Feel
- One-on-one battles with visible strength numbers and win odds before attacking (recall); promotions give a satisfying unit-keeping loop (XP = max(1, floor(iXP x opp/own strength)), iXP 4 attacker / 2 defender) [Combat](https://civfanatics.com/civ4/strategy/game-mechanics/combat-explained/).
- Happy/angry citizen faces and food-box progress are the legibility surface; "we love the king day" is a celebratory state [Happiness](https://civfanatics.com/civ4/strategy/empire-management/ways-into-happiness/).
- "Baba Yetu" title theme won a Grammy (2010) [Wikipedia](https://en.wikipedia.org/wiki/Civilization_IV).
- Camera/3D zoom and input specifics: (recall).

## Primitives to steal
- **Civic Slot Matrix** - 5 categories x several options, one pick each, upkeep scaling with size and city count. Why: build identity without an RPG tree; upkeep is the cost. Anarchy-on-switch penalty (recall) makes commitment real. Not for short sessions.
- **Whip = Population Into Production** - trade citizens for build progress at an unhappiness cost for 10 turns. Why: an exchange rate between two currencies creates a skill gap. Not for games where population is the score.
- **Catch-Up Research Multiplier** - 1 + 0.30 x (civs that know it / civs started). Why: trailing players catch up, leaders get no snowball on known tech. Not for isolated players with no contact.
- **Rated Combat Roll** - round win R/(1+R), damage from strength ratio, clamped 6-60 per hit, strength x HP. Why: legible odds and long fights reduce variance (law of large numbers). Not for fast action games.
- **Equal-Bonus Religions** - seven options with identical effects, differing only in who shares them. Why: choice becomes diplomatic, not min-max. Fragile if effects are not truly equal.
- **Mod-Hostile-Proof AI** - AI that keeps working when rules change, loaded via exposed data/DLL (Johnson). Why: community extends lifespan. Needs data-driven AI weights.

## What the designers said
- Soren Johnson (GDC 2008, "Playing to Lose") paraphrased: the real question for strategy AI is not "good" versus "fun"; Civ AI sits between those extremes ([Designer Notes](https://www.designer-notes.com/game-developer-columns/playing-to-lose-ai-and-civilization)).
- Johnson's GDC 2006 talk "Play Early, Play Often" retells the Civ 4 prototyping history with early demo versions ([Designer Notes](https://www.designer-notes.com/game-developer-columns/play-early-play-often-prototyping-civilization-4)); details were not in the fetched text.
- Sid Meier's "one-third old, one-third improved, one-third new" rule ([Series](https://en.wikipedia.org/wiki/Civilization_(series))).

## Sources
- https://en.wikipedia.org/wiki/Civilization_IV
- https://en.wikipedia.org/wiki/Civilization_IV:_Beyond_the_Sword
- https://en.wikipedia.org/wiki/Civilization_(series)
- https://en.wikipedia.org/wiki/Soren_Johnson
- https://www.designer-notes.com/game-developer-columns/playing-to-lose-ai-and-civilization
- https://www.designer-notes.com/game-developer-columns/play-early-play-often-prototyping-civilization-4
- https://www.designer-notes.com/game-developer-columns/25-years-of-civilization
- https://civfanatics.com/civ4/strategy/game-mechanics/combat-explained/
- https://civfanatics.com/civ4/strategy/empire-management/ways-into-happiness/
- https://civfanatics.com/civ4/strategy/game-mechanics/the-inner-mechanics-of-food-growth-granary-and-whipping/
- https://civfanatics.com/civ4/strategy/game-mechanics/technology-research-explained/
- https://civfanatics.com/civ4/strategy/game-mechanics/civic-upkeep-explained/
- https://civfanatics.com/civ4/strategy/game-mechanics/city-growth/
- https://civfanatics.com/civ4/strategy/peacemonger/julius-space-cadet-or-do-ais-dream-of-electric-sheep/
- https://civfanatics.com/civ4/strategy/empire-management/bts-a-guide-for-higher-difficulties-for-standard-speed-and-maps-emperor/
