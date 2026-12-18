# Fortnite (2017, Epic Games)

Coverage note: Epic's competitive AMA (403) and the Fortnite wiki (402) were not readable, and no designer talk was reached; mechanics come from Wikipedia, Epic's Creative docs and a storm guide. Treat per-phase storm numbers as the old Battle Royale values (fan guide), not current.

## Core loop and session shape
- Up to 100 players, solo or squads of 2 to 4, skydive from the Battle Bus onto a fixed island, loot randomly stocked chests, fight, and survive a shrinking storm to be last standing ([Wikipedia: Fortnite Battle Royale](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)). Inventory is 5 slots (same page).
- Target match length under 25 minutes ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)). Session arc: drop and loot, rotate with the storm, mid-game scrap, endgame build-fight in a tiny circle.
- Built in about two months on Save the World assets after PUBG's early-access success (July 2017), released free-to-play on 26 Sept 2017; building was kept because it differentiated the game from PUBG ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)).
- Variants keep the loop fresh: Zero Build (March 2022), Ranked (2023), Reload (40 players, respawns), OG, Blitz Royale (32 players, about five minutes) ([Wikipedia: Fortnite](https://en.wikipedia.org/wiki/Fortnite), [BR page](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)).

## Abilities and player possibilities
- Verbs: shoot, harvest with the pickaxe (wood, stone, metal), build walls, ramps, floors, roofs; revive squadmates ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)).
- Material trade-off: light materials build fast but break easily, strong materials hold but build slowly ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)). Building lets players improvise cover or high ground mid-fight (GameSpot) and "Fortnite is more about building than it is about shooting" (IGN), both quoted there.
- Loadout is looted, not chosen: weapon rarity Common, Uncommon, Rare, Epic, Legendary, Mythic, Exotic, with higher rarity doing more damage ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)). Loadout asymmetry arises from loot luck and 5 slots.
- Reboot Vans (April 2019) made revival risky ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)).
- Mastery ceiling: build editing, high-ground control, resource management. Barrier: Nintendo Life found the building interface hard for newcomers with no tutorials ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)). The building system was added before the team was sure how players would use it, since the shrinking zone seemed to work against permanent structures ([same](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)).
- Zero Build removes building and adds a regenerating overshield HP layer ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)).

## Progression and balancing
- No in-match progression beyond loot; meta-progression is a seasonal Battle Pass (tiered rewards, some free, V-Bucks cost; 1,000 V-Bucks at launch, 800 in March 2026), cosmetics only, funded by an Item Shop; Fortnite Crew subscription since Dec 2020 ([Wikipedia: Fortnite](https://en.wikipedia.org/wiki/Fortnite), [BR page](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)). 43 continuous seasons over 8 Chapters as of Dec 2026 ([Wikipedia: Fortnite](https://en.wikipedia.org/wiki/Fortnite)).
- Storm damage per circle (older BR guide): circles 1 to 5 at 1 per second, circle 6 at 2, circle 7 at 5, circle 8 at 8, circles 9 to 12 at 10; Storm Sickness at 600 total storm damage, death at 1000 ([Hotspawn](https://www.hotspawn.com/fortnite/guide/fortnite-storm-mechanics); tick interval not stated, and the numbers predate later rebalances).
- Storm in Creative (Zone Wars, a configurable example): six phases, end radii 50, 30, 20, 10, 5, 0 m, 10 s wait, 1 minute resize, damage 5%, 5%, 5%, 7%, 10%, 10% per tick; optional random movement of 50 to 75 m, and the next circle stays inside the previous if the max move is at most half the previous radius ([Epic docs: Zone Wars](https://dev.epicgames.com/documentation/en-us/fortnite/zone-wars-in-fortnite-creative)).
- Hotfix/vault levers: Epic can change weapon stats and item spawn rates by hotfix and remove unbalanced or unpopular items by vaulting; GamesRadar noted the meta shifts month to month ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)).
- Storm Surge (damage to low-damage players until the lobby count drops) is reported from an Epic AMA I could not open; treat as (recall).

## Story and quest design
- Story is told outside the match: NPCs, global live events and collaborations, with players framed as observers of world events rather than protagonists; creative director Donald Mustard's plan was a long-term narrative adaptable to player feedback ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)).
- Live events: the Marshmello concert (Feb 2019) in Party Royale drew over 10 million players; later concerts (Metallica, Travis Scott, Ariana Grande) drew millions ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)). The season change itself is the story beat (map changes), a "world as episode" model (recall).
- Quests in-match: seasonal challenge lists that award Battle Pass XP (recall).
- Save the World delivers progression through missions awarding heroes, schematics and survivors ([Wikipedia: Fortnite](https://en.wikipedia.org/wiki/Fortnite)).

## Enemy and opponent intelligence
- Opponents are human players; the storm is the pacing AI. Phased circles with waiting and resizing times push players together; in Creative the controller offers custom radii and random movement ([Epic docs](https://dev.epicgames.com/documentation/en-us/fortnite/zone-wars-in-fortnite-creative)).
- Bots fill lobbies for new players (recall; not sourced).
- The storm also acts as a clock that prevents camping: damage ramps and high-phase damage ends the match.

## Feel
- Third-person over-the-shoulder shooting with a very fast building action; building opportunity to improvise ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)). Cartoon art style, rarity colour coding for loot (recall). 35% of the GDC 2019 players were female per Epic ([Wikipedia](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)), showing the lower-violence look broadened reach.
- Readability: rarity colours, storm edge purple wall and a minimap circle (recall).

## Primitives to steal
1. **Shrinking safe zone with escalating damage:** circle radii shrink in phases (Zone Wars example 50, 30, 20, 10, 5, 0 m) with 1 minute resizes and damage rising from 5% to 10% per tick. Why: forces confrontation and gives every match a bounded length without a timer UI. Not for games where players should explore freely.
2. **Player-built terrain verb:** a cheap, fast build set (wall/ramp/floor/roof) with a speed versus durability material trade. Why: creates a skill ceiling and emergent cover in any space. Not if physics, nav or network cost cannot absorb it, or if the audience is casual (Nintendo Life: hard to learn).
3. **Random loot with rarity tiers and tight inventory (5 slots):** the loadout is found, not picked; rarity maps to damage. Why: every match feels different and every pickup is a decision. Not for competitive games that need equal starting options.
4. **Hotfix and vault levers:** data-driven item stats and spawn rates plus the ability to remove items. Why: balance without a client patch. Not if the live-ops cost is out of scope.
5. **Seasonal map and event as story:** world changes between seasons and one-time live events carry the plot. Why: narrative needs no match time. Not for single-player.
6. **Mode swap (Zero Build, Reload, Blitz):** same core with one rule removed. Why: low-cost variety and audience segmentation. Not for games with a single fragile balance.

## What the designers said
- Creative director Donald Mustard: the team loved battle royale games like PUBG, which inspired the mode ([Wikipedia: Fortnite Battle Royale](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale), quoted there).
- Epic on 2026 pricing: the change "frees up our teams to continue driving stories and building stuff you love" ([Wikipedia: Fortnite](https://en.wikipedia.org/wiki/Fortnite)); Tim Sweeney said Epic is "all in on AI" (same page).
- No GDC or interview page by the designers was reachable.

## Sources
- [Wikipedia: Fortnite Battle Royale](https://en.wikipedia.org/wiki/Fortnite_Battle_Royale)
- [Wikipedia: Fortnite](https://en.wikipedia.org/wiki/Fortnite)
- [Epic docs: Zone Wars in Fortnite Creative](https://dev.epicgames.com/documentation/en-us/fortnite/zone-wars-in-fortnite-creative)
- [Hotspawn: storm mechanics](https://www.hotspawn.com/fortnite/guide/fortnite-storm-mechanics)
