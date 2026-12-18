# The Elder Scrolls V: Skyrim (2011, Bethesda Game Studios)

Research note: most dedicated sources (UESP, Fandom, Game Developer, IGN, Eurogamer, GameSpot) returned 403/402/blocked and the search budget ran out mid-lane, so this file leans on Wikipedia, one Nesmith interview write-up, and UESP figures seen only as search snippets. A second pass is warranted; unverified claims are marked (recall).

## Core loop and session shape
- Open-world first-person/third-person action RPG: pick a direction, get distracted, find a dungeon, loot, level skills by using them. Team of ~100, supervised by Todd Howard; full development began after Fallout 3 (2008) ([Wikipedia](https://en.wikipedia.org/wiki/The_Elder_Scrolls_V:_Skyrim)).
- World hand-designed (not generated like Oblivion's landscape); similar size to Cyrodiil but more mountainous so slower to cross; nine holds each topographically distinct; Howard's stated goal: recapture the "wonder of discovery" of Morrowind (Wikipedia).
- Content scale: 150 dungeons built by 8 designers (Oblivion: 1), 244 quests, 300+ map-marked points of interest (Wikipedia).
- Main story deliberately skippable in practice; spine = "Dragonborn" learns shouts, learns Dragonrend, defeats Alduin (Wikipedia plot).
- Sales: 30M by Nov 2016, 60M+ by June 2023 (Wikipedia).

## Abilities and player possibilities
- No classes. 18 skills, 6 each in combat, magic, stealth; 3 attributes (health, magicka, stamina); 10 races ([Wikipedia](https://en.wikipedia.org/wiki/The_Elder_Scrolls_V:_Skyrim)).
- Use-based growth: each skill has its own XP bar filled by doing related actions; enough skill ups raise character level, which raises one attribute and gives 1 perk point; perks can be saved (Wikipedia). Critics praised the perk system and class removal. Patch 1.9 (18 Mar 2013) added Legendary skills (reset/uncap) (Wikipedia).
- Hand slots: weapons, shields and spells assigned to each hand, swap via favourites menu; two-handed items; shield bash; stamina-costing power attacks stagger; dual-casting boosts a spell; bows can bash in melee; sneak attacks and pickpocketing (Wikipedia).
- Shouts: 3 words per shout, strength depends on words spoken; words learned at word walls and unlocked with dragon souls; cooldown-limited (Wikipedia).
- Crafting (smithing, alchemy, enchanting) levels skills too (Wikipedia mentions smithing leveling; the rest (recall)).
- Crime: bounty system; options jail, pay, persuade, or kill witnesses; thane pardon if bounty under 3,000 (Wikipedia).
- Build space is effectively unbounded because perks are skill-gated and you can save points; mastery ceiling is the "do everything" generalist problem (recall).

## Progression and balancing
- Character XP to next level = (current level + 3) x 25, i.e. fXPLevelUpBase 75 + 25 per level; cumulative to level N = 12.5N^2 + 62.5N - 75; skill cost uses Mult x (level-1)^1.95 + Offset, e.g. Lockpicking mult 0.25 offset 300 (UESP figures via search snippet, [UESP Leveling](https://en.uesp.net/wiki/Skyrim:Leveling); page itself returned 403 so figures are secondhand).
- Character XP gained from skill use = new skill level x fXPPerSkillRank (default 1) (same snippet). So raising low skills is cheap and raising high skills yields more character XP per level.
- Level scaling: enemies and loot scale to player level within zone bands; UESP blog says a location locks at the level it had when first visited ([UESP blog snippet](https://blog.uesp.net/?p=1796), page 403; disputed on a talk page). Example scaling: Liches +15 health per player level, Ogres +26 (snippet).
- Oblivion lesson: involuntary major-skill levelling (athletics, armour) over-levels characters so scaled enemies feel disproportionately hard; IGN criticised scaling to level instead of to ability ([Wikipedia Oblivion](https://en.wikipedia.org/wiki/The_Elder_Scrolls_IV:_Oblivion)). Skyrim moved to use-based per-skill XP with perks as the choice layer (design shift, partly recall).
- Dragons spawn randomly and can attack towns; reviewers: predictable attack patterns, too easy at low level (Wikipedia).

## Story and quest design
- 244 quests; factions (Dark Brotherhood etc.) each have an independent quest path; some NPCs can become companions after a quest; killing an NPC can make some quests/items unobtainable (Wikipedia).
- Radiant Story: dynamic quests generated from templates, placed in locations the player has not visited, and tied to earlier adventures ([Wikipedia Radiant AI](https://en.wikipedia.org/wiki/Radiant_AI)). NPC side quests are adjusted based on nearby unexplored areas (Wikipedia Skyrim gameplay).
- Race matters more for NPC attitude (more racist culture) but never locks quests (Howard via Wikipedia).
- Story is told through environment (dungeons with small tableau stories) (recall).
- Bugs stem from "what you've done in what order and what's running" (Howard via Wikipedia): consequence of full emergent state.

## Enemy and opponent intelligence
- Radiant AI: NPCs get broad goals (example "Eat in this location at 2pm") and choose how to satisfy them; reduces per-NPC scripting so the world can be larger ([Wikipedia Radiant AI](https://en.wikipedia.org/wiki/Radiant_AI)). Skyrim NPCs farm, mill, mine, react to each other, converse in real time (Wikipedia Skyrim).
- Oblivion's version produced emergent theft/murder chains and was scaled down in later entries (Wikipedia Oblivion). Nesmith: Radiant AI was an "enormous" investment that took several games; Skyrim's smoother version was noticed less; killed NPC's relative can take their role, dropped items can start fights ([FRVR](https://frvr.com/blog/news/elder-scrolls-designer-explains-that-radiant-ai-is-an-enormous-investment-for-bethesda-but-every-improvement-actually-makes-it-less-noticeable-to-players/)).
- Combat AI is simple: melee called "flat" and "floaty", enemies "barely react to the hits" (Wikipedia reception). Dragons: predictable patterns, hard to hit airborne (Edge via Wikipedia).
- No difficulty director; difficulty is a slider and level scaling (recall).

## Feel
- Reviewer consensus: melee feels like "slicing air" with weak hit reaction (Wikipedia). Strengths are tactile exploration, shout presentation (choir of 30 layered to sound like 90 in the dragon language; Draconic with 34-character runic alphabet) (Wikipedia).
- Draw distance, dynamic light, snow and tree detail sell the place (Wikipedia). Mountains impede straight travel, forcing discovery.
- Large save files over 6 MB caused PS3 slowdowns (Wikipedia): a cost of persistent world state.

## Primitives to steal
1. **Use-based skill XP with a perk-point gate.** Skills level through use; N skill-ups = character level, +1 attribute, +1 perk. Why: practise equals progression, freedom to hybridise. Not for: games needing authored power curves (needs scaling). Beware grind exploits.
2. **Goal-driven ambient NPCs (Radiant AI).** Give NPCs goals with locations and times, not scripts. Deterministic schedules are cheaper; emergent theft/murder is a risk, cap it.
3. **Radiant Story template quests.** Generated quests placed at unvisited places and referencing past play; use as endless filler under a hand-authored spine. Not for: the main plot.
4. **Hand-slot loadout (each hand independently set; dual-cast).** Simple verb combinatorics. Not for: controllers with few buttons without a favourites menu.
5. **Shout = cooldown power gated by collected souls.** Rare currency unlocks signature abilities; word-by-word strength tiers.
6. **Locked-on-visit level bands.** Zone level fixed at first visit (disputed) avoids both trivial and impossible revisit; cost: world not fully dynamic.

## What the designers said
- Nesmith: Radiant AI took several games and an "enormous" investment; the better it is, the less players notice it ([FRVR](https://frvr.com/blog/news/elder-scrolls-designer-explains-that-radiant-ai-is-an-enormous-investment-for-bethesda-but-every-improvement-actually-makes-it-less-noticeable-to-players/)).
- Howard on bugs: they come from "what you've done in what order and what's running" ([Wikipedia](https://en.wikipedia.org/wiki/The_Elder_Scrolls_V:_Skyrim)).
- Howard (2025) calls the Radiant AI origin "a napkin story" ([PC Gamer](https://www.pcgamer.com/games/the-elder-scrolls/skyrims-version-of-radiant-ai-was-developed-from-a-drawing-todd-howard-made-on-a-napkin/); article body was not retrievable, only the quote).

## Sources
- https://en.wikipedia.org/wiki/The_Elder_Scrolls_V:_Skyrim (3 chunks)
- https://en.wikipedia.org/wiki/Radiant_AI
- https://en.wikipedia.org/wiki/The_Elder_Scrolls_IV:_Oblivion
- https://en.wikipedia.org/wiki/Skyrim_modding
- https://frvr.com/blog/news/elder-scrolls-designer-explains-that-radiant-ai-is-an-enormous-investment-for-bethesda-but-every-improvement-actually-makes-it-less-noticeable-to-players/
- https://www.pcgamer.com/games/the-elder-scrolls/skyrims-version-of-radiant-ai-was-developed-from-a-drawing-todd-howard-made-on-a-napkin/ (stub)
- Search snippets only: https://en.uesp.net/wiki/Skyrim:Leveling, https://blog.uesp.net/?p=1796
