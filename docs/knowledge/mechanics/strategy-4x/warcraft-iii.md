# Warcraft III (2002, Blizzard Entertainment)

Research note: web search was unavailable for this lane (budget exhausted), so sources are fetched Wikipedia pages and Liquipedia raw wikitext. Talk and postmortem material could not be reached; gaps are marked (recall) rather than filled.

## Core loop and session shape
- Two resources (gold, lumber) plus a food cap; workers mine gold at a main or expansion, the player trains an army around 1-3 heroes, creeps neutral camps for XP and items, and fights ([Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)).
- Upkeep taxes gold income as the army grows, so armies stay small and every unit matters ([Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)). Four races: Humans, Orcs, Night Elves, Undead.
- Development tested several resource systems (gold, lumber, mana stones, upkeep) and at one stage planned a single resource and five races before settling ([Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)).
- Day/night cycle: most creeps sleep at night, making scouting and creeping safer but vision shorter ([Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)).
- Session shape: a 1v1 melee game runs about 10-25 minutes (recall); opening is hero-first, creep route, expand, then tech tiers.

## Abilities and player possibilities
- Heroes: level cap 10; 3 normal spells and an ultimate at hero level 6; ability levels unlock at hero levels 3 and 5 ([Liquipedia Experience](https://liquipedia.net/warcraft/index.php?title=Experience&action=raw)). Six item slots ([Liquipedia Hero](https://liquipedia.net/warcraft/index.php?title=Hero&action=raw)).
- Attribute effects per point: Strength +25 HP and +0.05 regen/s; Agility +0.3 armor and +2% attack speed; Intelligence +15 mana and +0.05 mana regen/s; primary attribute +1 damage ([Liquipedia Hero](https://liquipedia.net/warcraft/index.php?title=Hero&action=raw)).
- Items: permanent, charged, power-up (tomes), artifacts (levels 7-8); all items have 75 HP and sell for half cost ([Liquipedia Items](https://liquipedia.net/warcraft/index.php?title=Items&action=raw)). Shops include Goblin Merchant, Marketplace, Arcane Vault.
- Neutral Tavern: heroes hireable from 135 s; first hero 5 food only, second and third cost 425 gold + 135 lumber + 5 food and need a tier 2 or 3 hall ([Liquipedia Tavern](https://liquipedia.net/warcraft/index.php?title=Tavern&action=raw)).
- Build space: tech tier path, creep route, hero selection, item choices, expansion timing. Mastery ceiling lies in micro of hero spells, retreat/item use and creep-route efficiency (recall).
- The Frozen Throne added five neutral heroes, runes dropped by defeated enemies, naval play and reworked attack/armor types ([Wikipedia TFT](https://en.wikipedia.org/wiki/Warcraft_III:_The_Frozen_Throne)).

## Progression and balancing
- Upkeep tiers (food used to gold income retained) ([Liquipedia Upkeep](https://liquipedia.net/warcraft/index.php?title=Upkeep&action=raw)):

| Food used | Upkeep | Gold income |
|---|---|---|
| 0-50 | none | 100% |
| 51-80 | low | 70% |
| 81+ | high | 40% |

- Hero XP to reach level L is 50*(L^2+L-2); thresholds 200, 500, 900, 1400, 2000, 2700 for levels 2-7 ([Liquipedia Experience](https://liquipedia.net/warcraft/index.php?title=Experience&action=raw); the page's starred values for levels 8-10 conflict with its own formula, which gives 3500, 4400, 5400).
- Creep XP by unit level: 25, 40, 60, 85, 115, 150 for levels 1-6; summons give 50%; enemy hero kill XP 100/120/160/220 for levels 1-4 and 300+100 per level over 5 ([Liquipedia Experience](https://liquipedia.net/warcraft/index.php?title=Experience&action=raw)). Frozen Throne reduces creep XP for low heroes: 80%/70%/60%/50% at hero levels 1-4 and none from 5 (same source, as listed there).
- Armor reduction = 0.06*A / (1 + 0.06*A): 5.66% at 1, 23.08% at 5, 37.5% at 10, 60% at 25; negative armor amplifies as 2 - 0.94^A ([Liquipedia Armor](https://liquipedia.net/warcraft/index.php?title=Armor&action=raw)). Diminishing returns keep armor from hitting immunity.
- Revival: altar costs 160 gold at level 1 rising 40 per level to 520 at level 10, with time capped at 110 s; tavern revival is instant for about double gold plus lumber ([Liquipedia Hero](https://liquipedia.net/warcraft/index.php?title=Hero&action=raw)).
- Worker income: 10 gold per 5 s each (2 gold/s) before upkeep; about five per mine is optimal ([Liquipedia Gold Mine](https://liquipedia.net/warcraft/index.php?title=Gold_Mine&action=raw)).
- Reviewers found factions balanced with built-in anti-rush safeguards ([Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)). TFT raised food and upkeep thresholds slightly, cut building costs for faster openings and added early defences against hero rushes ([Wikipedia TFT](https://en.wikipedia.org/wiki/Warcraft_III:_The_Frozen_Throne)).

## Story and quest design
- One campaign per race, chapters played in order, optional prologue as tutorial; "seamless quests" with no briefing screens, main quests advance, side quests are discovered ([Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)).
- Template: simple intro level, one or two mechanics levels, a base-building mission, a final epic battle; heroes carry XP between missions (same source). Story told with in-engine cutscenes and pre-rendered cinematics; Chris Metzen wrote most missions.
- The Frozen Throne campaigns have varied objectives (several armies at once, limited units); the Horde campaign used RPG leveling past the normal cap and was released in acts after player feedback ([Wikipedia TFT](https://en.wikipedia.org/wiki/Warcraft_III:_The_Frozen_Throne)).
- Waypoint called the story one of the great single-player campaigns ([Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)).

## Enemy and opponent intelligence
- Neutral camps are rated by total creep level: green 1-9, yellow 10-19, red 20+; green camps may drop level 2 items, red camps up to level 6; usually only the strongest unit holds the item ([Liquipedia Creeps](https://liquipedia.net/warcraft/index.php?title=Creeps&action=raw)).
- Creeps sleep at night and wake when attacked, when a building goes up too near, or when a neutral building is used; some never sleep and wake the camp on approach (same source). Camp color is a readable risk label.
- Melee AI difficulty was selectable on custom maps in TFT ([Wikipedia TFT](https://en.wikipedia.org/wiki/Warcraft_III:_The_Frozen_Throne)); computer AI scripting behaviour was not documented in fetched sources (recall: scripted build orders, hero creeping, harass).

## Feel
- Art moved from realism to bold colours and a comic-book look (Samwise Didier per [Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)). Silhouettes and team colour keep fights readable.
- Repeatedly clicking a unit triggers escalating comic voice lines (same source).
- Heroes get a small party feel with few units, so selection and spell hotkeys carry the control scheme (recall).

## Primitives to steal
- **Upkeep Tax Ladder**: income retained steps 100% / 70% / 40% at 50 and 80 food. Punishes mass, rewards quality and keeps armies small enough to read. Skip it when your fantasy is huge armies.
- **Hero XP Leash**: kill XP only gives a hero levels up to a point (TFT cuts creep XP to zero from hero level 5), forcing contested map fights. Not for solo games without opponents.
- **Color-Rated Camps**: total creep level sets green/yellow/red; item level scales with it. Players read risk-reward at a glance; works in any exploration game.
- **Day/Night Risk Window**: sleeping creeps at night trade vision for safety. Cheap system clock that creates timing decisions.
- **Diminishing Armor Curve**: reduction = 0.06A/(1+0.06A). Never reaches 100%, so stacking stays useful but not broken.
- **Revive Price Ladder**: cost 160 + 40 per level, time capped at 110 s. Death is a tax that scales with investment.

## What the designers said
- Lead designer Rob Pardo (paraphrased) said an early over-the-shoulder, no-base "Warcraft Legends" concept failed after a year and the RTS framework was reused ([Wikipedia](https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos)).
- Blizzard first marketed it as role-playing strategy and downplayed base building (same source); the final game kept both.
- Art director Samwise Didier described the shift to a bolder comic style (same source).

## Sources
- https://en.wikipedia.org/wiki/Warcraft_III:_Reign_of_Chaos
- https://en.wikipedia.org/wiki/Warcraft_III:_The_Frozen_Throne
- https://liquipedia.net/warcraft/index.php?title=Upkeep&action=raw (also Hero, Experience, Items, Creeps, Armor, Gold_Mine, Tavern)
