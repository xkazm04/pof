# Legend of Grimrock 2 (2014, Almost Human)

## Core loop and session shape
- Real-time, tile-based, first-person party crawler: 1 to 4 characters moving as one unit on a grid, with multi-height levels, persistent injuries and underwater sections ([Wikipedia](https://en.wikipedia.org/wiki/Legend_of_Grimrock_II)).
- Sequel shift: began as DLC for Grimrock 1, outgrew it; in early 2013 the team picked an island setting, which pushed the design toward nonlinearity (indoor + outdoor, woods, swamps, ruins). Budget was "significantly higher", mainly a larger team and about twice the dev time ([Wikipedia](https://en.wikipedia.org/wiki/Legend_of_Grimrock_II); [PC Gamer](https://www.pcgamer.com/uk/legend-of-grimrock-2-screenshots-accompany-a-round-up-of-new-features/)).
- Goal structure: collect elemental gems to open the central castle (Wikipedia). Many puzzles are optional and pay out better gear (Wikipedia).
- Hard modes remove the in-game map and allow saving only at set locations, once each (Wikipedia). Difficulty is therefore partly an information tax.
- Added day/night cycle, 22 new monsters, 100+ new items (PC Gamer features page, above).

## Abilities and player possibilities
- Verbs: step/strafe/turn on the grid, click a weapon slot to attack, cast by entering runes, throw, shoot, brew potions, use items (Game Developer analysis of Grimrock 1, same input model: [Game Developer](https://gamedeveloper.com/design/a-grim-reminder-an-analysis-of-legend-of-grimrock)).
- Four primary stats: Strength (damage, max load, fire res), Dexterity (evasion, accuracy, shock res), Vitality (health, regen, poison res), Willpower (energy, cold res) ([Gamepressure](https://www.gamepressure.com/grimrock2/statistics-primary-abilities-and-resistances/z16cc5)). Per point Dex gives Resist Shock +2, Evasion +1, Accuracy +2 (search snippet of Gamepressure; not verified on a fetched page).
- 16 skills, max level 5 each; start with 2 skill points, +1 per level-up ([Gamepressure skills](https://www.gamepressure.com/grimrock2/skills/z36cc7)). Examples: weapon skills +20% damage per level; Missile L4 ignores 20 armor; Critical +3%/level, L3 dagger backstab = triple damage; Dodge +3 Evasion/level, L3 -10% cooldown; Accuracy L2 allows melee from the second row; Armor +5% Protection per piece; element magic +20% damage per level, L5 +50 resistance of that element.
- Two permanent traits chosen at creation from 24, several race-locked: Aggressive +4 damage, Evasive +5 evasion, Tough +20 health, Quick -10% cooldown (Insectoid), Rage +10 Str under 20% health (Minotaur), Fast Learner +10% XP (Human), Mutation +1 random attribute per level (Ratling), Poison Immunity (Lizardman) ([Gamepressure traits](https://www.gamepressure.com/grimrock2/secondary-abilities-and-traits/z26cc6)).
- Build space = race x class x 2 traits x skill spread; classes in G2 add one new class and one new race over G1 ([PC Gamer](https://www.pcgamer.com/uk/legend-of-grimrock-2-screenshots-accompany-a-round-up-of-new-features/)).
- Spells hit the whole party if cast at a nearby wall, scaled by each hero's resistance ([Gamepressure battle](https://gamepressure.com/grimrock2/battle-mechanism/zd6cca)). Friendly fire is a risk/reward.
- Heroes stand in 2 lines forming a square; frontal attacks hit the front hero (or both on burst/double strike); no diagonals (Gamepressure battle).
- Overloading one character slows the whole party (Gamepressure traits page, Max Load row).

## Progression and balancing
- XP from kills grants skill points (Wikipedia). Level-ups are slow, small, and mostly skill-driven rather than stat-driven.
- Action cooldown: each attack is followed by a wait of "a couple of seconds"; one hero's cooldown does not stop others (Gamepressure battle). Quick trait and Dodge L3 shorten it.
- Hit chance depends mainly on Accuracy; evasion can reduce damage to zero (Gamepressure traits). Exact formula not published on pages read.
- Fixed item placement: in Grimrock 1 all items are placed before play, so a build can starve if no weapon of that type exists; some weapon classes are rarer (Game Developer, G1). Treat as likely true in G2 but not verified there (recall).
- Spell access in G1 gated by scrolls revealing rune combinations and level; mages can be unable to cast for several floors (Game Developer).
- Energy-based casting with rest regeneration (Concentration L3 +25% resting regen), food consumption modifiers from traits (Endurance -25%).

## Story and quest design
- Frame: prisoners shipwrecked on the island of Nex; elemental gems open the castle; an alternate ending reveals the island's purpose (Wikipedia). Lore is light and delivered via notes and environment (recall).
- Lead designer's position: "A game with no predetermined story can tell a thousand stories" (G1-era interview, [GameBanshee](http://www.gamebanshee.com/kh3d)).
- Quests are puzzles: observation, riddles, logic, hidden treasures and mechanical puzzles; many optional with better loot (Wikipedia). Answers are "nearly always rooted in logic or interpretation" per a review summary (search snippet of GameSpot review, not fetched).
- G1 had a puzzle per linear floor, some gating progress, some gating loot; quality varied, some hidden switches felt arbitrary (Game Developer analysis). G2 goes nonlinear to lower the cost of one blocked puzzle.

## Enemy and opponent intelligence
- AI "entirely" rewritten after G1 monsters calmly followed retreating players while being hit ([Shacknews](https://www.shacknews.com/topic/almost-human)).
- Häkkinen: "monsters are now smarter and they know how to use their larger numbers to their advantage"; some call allies and use group tactics; expanded tactic set; many monsters have multiple special attacks and unique behaviours ([PC Gamer](https://www.pcgamer.com/uk/legend-of-grimrock-2-screenshots-accompany-a-round-up-of-new-features/)).
- G1 baseline: single enemies are easy; groups become positioning problems (box-in vs corridor) (Game Developer). Grid + 4 directions makes surrounded a binary state.
- The original exploit: sidestep and hit an enemy before it turns (Escapist, search snippet only).
- No director/difficulty AI found in sources; difficulty is mode-level (map off, limited saves).

## Feel
- Click-to-attack on weapon icons; fast clicking wins 1v1 (Game Developer). Movement is stepwise on the grid, WASD (PC Gamer essay title: "Wonderful WASD", body not retrievable: [PC Gamer](https://www.pcgamer.com/uk/legend-of-grimrock-and-the-value-of-simple-input)).
- Readability: tile-based means enemy threat is geometric; art uses shared textures at 1024x1024 per 3x3 m cell ([GameBanshee](http://www.gamebanshee.com/k3rwk)).
- Rune casting is manual and unsaved: in G1 no auto-cast; many mages are tedious (Game Developer); G2 claims "streamlined spellcasting" (PC Gamer).

## Primitives to steal
1. **Cooldown-per-hero, not per-party.** Each hero has an independent post-action wait of ~2 s; shorten by trait/skill (-10%). Why: lets four slots stagger and keeps real-time skill in a 4-body party. Not for: turn-based designs.
2. **Grid positioning pressure.** Four-direction tiles + groups = box-in vs corridor decisions; single enemies are cheap. Why: binary geometry, easy to author and test. Not for: free-camera games.
3. **Two permanent traits at creation (menu of ~24, some race-locked).** Cheap identity layer with flat numbers (+4 dmg, +5 evasion, -10% cooldown). Not for: games with respec as core.
4. **Rune-grid spell input.** 3x3 grid combination, scrolls teach combos, level gate. Why: casting is a knowledge skill. Not for: when the player cannot look up info (add a journal).
5. **Optional puzzle = better loot; nonlinear map as safety valve.** A blocked puzzle never blocks the whole game. Cost: more content unseen.
6. **Skill 5-pip ladder with breakpoints** (L3/L5 unlocks: dual wield, backstab x3, melee from row 2). Why: players chase thresholds. Not for: continuous-curve systems.

## What the designers said
- Häkkinen on the AI rewrite: monsters "know how to use their larger numbers to their advantage" ([PC Gamer](https://www.pcgamer.com/uk/legend-of-grimrock-2-screenshots-accompany-a-round-up-of-new-features/)).
- Häkkinen on setting: "An island is a perfect place to setup an unforgettable dungeon crawling experience" (same page).
- Almost Human feel puzzles and party-based play "are lacking in modern RPGs today" ([GameBanshee interview](http://www.gamebanshee.com/kh3d), G1-era).

## Sources
- https://en.wikipedia.org/wiki/Legend_of_Grimrock_II
- https://www.pcgamer.com/uk/legend-of-grimrock-2-screenshots-accompany-a-round-up-of-new-features/
- https://www.shacknews.com/topic/almost-human
- https://gamedeveloper.com/design/a-grim-reminder-an-analysis-of-legend-of-grimrock
- https://gamepressure.com/grimrock2/battle-mechanism/zd6cca
- https://www.gamepressure.com/grimrock2/skills/z36cc7
- https://www.gamepressure.com/grimrock2/secondary-abilities-and-traits/z26cc6
- https://www.gamepressure.com/grimrock2/statistics-primary-abilities-and-resistances/z16cc5
- http://www.gamebanshee.com/k3rwk
- http://www.gamebanshee.com/kh3d
- https://www.pcgamer.com/uk/legend-of-grimrock-and-the-value-of-simple-input (truncated)
