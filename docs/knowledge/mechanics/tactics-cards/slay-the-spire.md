# Slay the Spire (2019, Mega Crit)
> Deep pass 2026-12-18. WebSearch budget was exhausted; pages fetched by known URL. The GDC 2019 talk (Giovannetti, "Metrics Driven Design and Balance") was only available as a promo summary; the PC Gamer interview body was truncated. (recall) = unverified memory.

## Core loop and session shape
- Roguelike deck-builder: climb a procedurally generated spire as one of four characters; each has different starting health, a unique starting relic, gold and a starter deck. Death ends the run and you restart from the bottom ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Combat: each turn draw a fresh hand and gain 3 energy; unplayed cards are discarded at turn end ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)); energy does not carry over except with the Ice Cream relic ([wiki.gg Energy](https://slaythespire.wiki.gg/wiki/Energy)). (recall) hand is 5 cards, limit 10.
- Map: each act has 17 floors; fixed floors: floor 1 easy fights, floor 9 treasure, floor 15 rest sites, floor 16 leads to the boss. Random rooms: Normal 53%, Elite 8%, Rest 12%, Merchant 5%, Unknown 22% ([wiki.gg Map Generation](https://slaythespire.wiki.gg/wiki/Map_Generation)). From Ascension 1 elites increase by about 60%.
- Optional Act IV with three keys leads to the Heart of the Spire ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)). (recall) a run takes about 40-60 minutes.
- Release: early access Nov 2017; full release 23 Jan 2019; four characters, the fourth added free 14 Jan 2020 ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).

## Abilities and player possibilities
- Card types: attack, skill, power; Wounds and Curses clog the hand. Relics are permanent buffs; potions single-use ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- After each win you choose one of three random cards (or skip); campfires let you heal or upgrade ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Ironclad: 80 starting HP (75 at Ascension 14), relic Burning Blood heals 6 HP at combat end, starter deck of 10 (5 Strike, 4 Defend, 1 Bash); pool of 72 cards (20 common, 36 uncommon, 16 rare) ([wiki.gg Ironclad](https://slaythespire.wiki.gg/wiki/Ironclad)). Giovannetti said about 75 cards per pool gave the right strategic balance ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Synergy is intentional: in a single-player game synergies are a positive because no opponent feels overwhelmed ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Core tension is risk versus reward, restated by the map, elites, boss relics, shops, rest sites and drafts ([design tensions](https://saschb2b.github.io/game-mechanics/games/slay-the-spire/design-tensions)). Mega Crit refused to let players pick their starting rare, so players adapt to what they are dealt (same source).
- Mastery ceiling: Ascension 20 plus a double boss; skill is deck thinness, skipping cards and route choice (recall for the skill specifics).

## Progression and balancing
- Ascension: up to 20 cumulative penalties. A1 about 60% more elites; A2-4 normal/elite/boss deal more damage; A5 only heal 75% of missing HP after a boss; A6 start at -10% HP; A7-9 tougher enemies; A10 start with the curse Ascender's Bane; A11 one fewer potion slot; A12 upgraded cards half as common in acts 2-3; A13 25% less boss gold; A14 max HP -5 (Ironclad) or -4; A15 harsher events; A16 shops cost 10% more; A17-19 harder movesets; A20 two bosses at the end of Act 3 ([wiki.gg Ascension](https://slaythespire.wiki.gg/wiki/Ascension)). Note the mix: small tax levels, then behavior changes, then a capstone.
- Meta-progression unlocks variety, not power, rejecting the "Hades model" ([design tensions](https://saschb2b.github.io/game-mechanics/games/slay-the-spire/design-tensions)).
- Metrics: win and pick rates tracked over "millions of runs", "thousands of card ideas" cut in pruning ([design tensions](https://saschb2b.github.io/game-mechanics/games/slay-the-spire/design-tensions)); the team removed cards players rarely picked and cards that were overpowered in winning decks, and used Netrunner experts and streamers as playtesters ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)). The GDC talk summary lists metrics from early development, Early Access data and keeping feel across a year of updates ([Game Developer](https://gamedeveloper.com/design/learn-i-slay-the-spire-i-s-metrics-driven-approach-to-game-balancing-at-gdc-2019)).
- Known tensions: Act 2 hallway fights can be harder than the Act 1 boss; Watcher strong at low ascension; Defect slow in Act 1; card offering RNG can starve an archetype ([design tensions](https://saschb2b.github.io/game-mechanics/games/slay-the-spire/design-tensions)).
- Commercial: about 2,000 copies in the first weeks, 500,000 players by Feb 2018, 1 million by June 2018, 1.5 million by Mar 2019; a Chinese streamer's feature drove the rise ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Hard-pool encounter weights: e.g. Snake Plant 6, Centurion and Mystic 6, Snecko 4, Large Slime 2, Swarm of Slimes 1 ([wiki.gg Enemies](https://slaythespire.wiki.gg/wiki/Enemies)).

## Story and quest design
- Almost none: the run is the narrative. Quest-like content is node choice: events (choice-based) ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)) and the optional Act IV key hunt.
- Encounter selection acts as pacing: first 2 fights per act (3 in Act 1) come from an easy pool; the same encounter cannot repeat within the next 2 fights; specific bad adjacencies are blocked ([wiki.gg Enemies](https://slaythespire.wiki.gg/wiki/Enemies)).
- Unknown rooms resolve to Monster, Merchant, Treasure or Event when entered; the chance of the type you hit resets to baseline while others grow, which prevents streaks ([wiki.gg Map Generation](https://slaythespire.wiki.gg/wiki/Map_Generation)).
- Seeds fix each act's layout, room types and bosses; character and Ascension do not change it ([wiki.gg Map Generation](https://slaythespire.wiki.gg/wiki/Map_Generation)).

## Enemy and opponent intelligence
- Enemies reveal their next move. The game first used a "Next Turn" system (select targets to preview), then icon "Intents"; early icons showed attack ranges, but playtesters found exact numbers more engaging and better for planning ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Moves come from weighted state machines. Jaw Worm: HP 40-44 (42-46 at A7+); first move always Chomp (11 damage, 12 at A2+); then 59% Bellow / 41% Thrash; after Bellow 56% Thrash / 44% Chomp; after Thrash 45% Bellow, 30% Thrash, 25% Chomp ([wiki.gg Jaw Worm](https://slaythespire.wiki.gg/wiki/Jaw_Worm)).
- Gremlin Nob: HP 82-86 (85-90 at A8); Enrage gives it Strength each time you play a Skill; always opens with Bellow, then 33% Skull Bash (6 damage + 2 Vulnerable) and 67% Bull Rush (14), never Bull Rush three times in a row; at A18 it follows a fixed pattern ([wiki.gg Gremlin Nob](https://slaythespire.wiki.gg/wiki/Gremlin_Nob)). This is a "reads your deck" rule that punishes autopilot.
- Ascension scales behavior, not only numbers: Jaw Worm Horde Bellow gives 3 Strength + 6 Block, 4 + 6 at A2+, 5 + 9 at A17+ ([wiki.gg Enemies](https://slaythespire.wiki.gg/wiki/Enemies)).
- Enemies are not smart; they are legible, with randomness in move choice and hard anti-repeat rules (caps on repeating a move).

## Feel
- Telegraphed numbers turn each turn into arithmetic puzzle: "block X versus incoming Y" ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Giovannetti felt too many numbers could overwhelm players, but playtesting showed otherwise ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Fast restart after death, short combats and constant small choices; card draft is the dopamine beat (recall).
- Libgdx engine; Yano later criticised it as frequently broken by OS updates and lacking console support; the sequel (early access March 2026) uses Godot ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Reception: Metacritic PC 89; PC Gamer Best Design 2019; IGN 9/10 ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).

## Primitives to steal
1. **Intent numbers** - show the exact next enemy action and damage. Why: turns combat into solvable planning; playtests rejected vague icons. Not for ambush tension.
2. **Cumulative ascension ladder** - 20 stacked modifiers, mixing resource taxes (-10% HP, -1 potion slot, +10% shop prices) with behavior changes and a capstone (double boss). Why: lets veterans self-tune without new content. Not for taxes that are merely tedious.
3. **Draft-3-or-skip** - after each fight offer 3 cards, allow skip. Why: deck quality is the build and bloat is the risk. Needs a pool of about 70 cards for variety.
4. **Map-node risk budget** - visible branching map with fixed beats (floor 9 treasure, floor 15 rest) and weighted random rooms (53/8/12/5/22). Why: the player trades safety for reward before every fight. Not for linear stories.
5. **Weighted-with-guards enemy moves** - weighted random next move plus "never X three times". Why: unpredictability without unfairness. Pair with intent display.
6. **Skill-punisher elite** - an enemy whose buff keys off a card type (Enrage on Skills). Why: forces deck-aware play. Use sparingly or it becomes a gate.
7. **Metrics-pruned content** - log win and pick rates per card and relic and cut outliers. Why: finds dead and dominant cards. Needs enough runs; pointless pre-launch.

## What the designers said
- Giovannetti: roughly 75 cards per character pool gave the right strategic balance; too many numbers could overwhelm but playtests showed otherwise ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).
- Mega Crit's GDC 2019 talk covered metrics from early development, Early Access data, community feedback and keeping feel across a year of updates ([Game Developer](https://gamedeveloper.com/design/learn-i-slay-the-spire-i-s-metrics-driven-approach-to-game-balancing-at-gdc-2019)). Only the summary was readable.
- Streamers are not afraid to "speak their minds" and helped balance ([Wikipedia](https://en.wikipedia.org/wiki/Slay_the_Spire)).

## Sources
- [Wikipedia Slay the Spire](https://en.wikipedia.org/wiki/Slay_the_Spire)
- [Game Developer, GDC 2019 preview](https://gamedeveloper.com/design/learn-i-slay-the-spire-i-s-metrics-driven-approach-to-game-balancing-at-gdc-2019)
- [Design tensions](https://saschb2b.github.io/game-mechanics/games/slay-the-spire/design-tensions)
- wiki.gg: [Ascension](https://slaythespire.wiki.gg/wiki/Ascension), [Map Generation](https://slaythespire.wiki.gg/wiki/Map_Generation), [Enemies](https://slaythespire.wiki.gg/wiki/Enemies), [Jaw Worm](https://slaythespire.wiki.gg/wiki/Jaw_Worm), [Gremlin Nob](https://slaythespire.wiki.gg/wiki/Gremlin_Nob), [Ironclad](https://slaythespire.wiki.gg/wiki/Ironclad), [Energy](https://slaythespire.wiki.gg/wiki/Energy)
- [PC Gamer, standfirst only](https://www.pcgamer.com/au/slay-the-spire-designer-discusses-new-characters-and-card-game-inspirations/)
