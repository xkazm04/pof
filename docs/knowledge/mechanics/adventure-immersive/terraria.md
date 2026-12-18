# Terraria (2011, Re-Logic / Andrew Spinks)

## Core loop and session shape
- Dig, collect, craft, build housing, fight a gated boss, unlock the next ore/biome tier. Development began 2011 under Andrew Spinks (XNA, previously a Super Mario Bros X fan game); PC release 16 May 2011 after a beta leak forced it early ([Wikipedia](https://en.wikipedia.org/wiki/Terraria)).
- Content grew through free updates: 1.0.5 potions (Jun 2011), 1.1 Wall of Flesh and Hardmode (Dec 2011), 1.3 Moon Lord (2015), 1.4 Expert/Master/Journey (2020) ([Wikipedia](https://en.wikipedia.org/wiki/Terraria)).
- Session shape: a day of mining/building, night events and boss summons; the macro-loop is the progression ladder below.

## Abilities and player possibilities
- Four damage classes: melee (no resource, 196 weapons listed), ranged (ammo, 112), magic (mana per use, 81), summon (minions/sentries/whips, 64) ([Damage page via wiki.gg Classes](https://terraria.wiki.gg/wiki/Classes)).
- Bonuses are additive into a per-class multiplier (Ranger Emblem +0.15, Destroyer Emblem +0.1 to all); +-15% random variance; crits double damage; summon generally cannot crit ([Classes](https://terraria.wiki.gg/wiki/Classes)).
- Reforging: modifiers are uniform random with no memory; about 13 tries for a 50% chance at a specific accessory modifier, 25 to 28 for large weapon pools; tier +2 adds about +46% to +210% item value; cost is 1/3 of buy value, 20% off with Discount Card ([Modifiers](https://terraria.wiki.gg/wiki/Modifiers)). Build space is thus gear x modifier gambling.
- Multiplicative damage reduction stacks: Worm Scarf 17%, Solar Breastplate 12%, Solar Shield 20%, Endurance Potion 10% give about 47.4%; with Frozen Shield 25% about 60.6% ([Defense](https://terraria.wiki.gg/wiki/Defense)).

## Progression and balancing
- Pre-Hardmode gate chain: Eye of Cthulhu -> Goblin Army / evil-biome boss -> Skeletron (opens Dungeon) -> Queen Bee -> Underworld -> Wall of Flesh (starts Hardmode). Hardmode: three ore tiers (Cobalt/Palladium, Mythril/Orichalcum, Adamantite/Titanium), mechanical bosses (any order), Plantera, Golem, Lunar events, Moon Lord ([Progression](https://terraria.wiki.gg/wiki/Progression)).
- Defense formula: player net damage = floor(attack - defense x f), f = 0.5 Classic, 0.75 Expert, 1 Master; enemies use floor(attack - defense/2); minimum 1 damage. Example: 40 attack vs 20 defense gives 30 / 25 / 20 across Classic / Expert / Master ([Defense](https://terraria.wiki.gg/wiki/Defense)).
- Armor penetration: if AP > enemy defense, all defense is ignored, else bonus is AP/2 ([Defense](https://terraria.wiki.gg/wiki/Defense)).
- Difficulty ladder: Expert about 2x enemy health and damage, Master 3x (Legendary 5.33x damage, 4x HP), coin drops 2.5x; bosses get a per-boss boost factor and multiplayer HP scaling 1 + 0.35 for second player (3 players about 1.92x) ([Expert Mode](https://terraria.wiki.gg/wiki/Expert_Mode)).
- Journey Mode: enemy difficulty slider 0.5x to 3x, items research counts (weapons 1, blocks/ores/coins 100, walls 400), spawn rate 0x to 10x ([Journey Mode](https://terraria.wiki.gg/wiki/Journey_Mode)).
- Sales: 50k day one, 432k first month, 20M by Feb 2017 ([Wikipedia](https://en.wikipedia.org/wiki/Terraria)).

## Story and quest design
- No quest log. Story is the gate order itself, and each defeated boss flips world state: Wall of Flesh -> Hardmode; first mechanical boss enables Solar Eclipses, Old One's Army tier 2, Life Fruit; Golem opens late-game events ([Progression](https://terraria.wiki.gg/wiki/Progression)).
- Town NPCs are the reward channel: 26 town NPCs, 8 normally Hardmode; each needs its own valid house (enclosed, player walls, furniture, home tile); a homeless NPC arrives at most once per day (about 63.25% daily chance at default speed) and leaves at 6 PM if unhoused ([NPCs](https://terraria.wiki.gg/wiki/NPCs)).
- Unlock triggers are deeds (Goblin Tinkerer after Goblin Army, Witch Doctor after Queen Bee, Steampunker after a mechanical boss) ([Progression](https://terraria.wiki.gg/wiki/Progression)).

## Enemy and opponent intelligence
- Eye of Cthulhu phase 1: floats above, spawns 3-4 Servants, then three charges; phase 2 below 50% HP (65% in Expert/Master): spins, then three faster rams, no servants; Expert adds a chain-dash that becomes nearly continuous near death. HP 2800/3640/4641, defense drops to 0 in phase 2 ([Eye of Cthulhu](https://terraria.wiki.gg/wiki/Eye_of_Cthulhu)).
- Natural Eye summon checked at dusk 7:30 PM: needs >= 200 max HP, >= 11 defense, >= 4 town NPCs, then 1/3 roll ([Eye of Cthulhu](https://terraria.wiki.gg/wiki/Eye_of_Cthulhu)). Boss readiness is read from the player's state.
- Wall of Flesh: 8,000 / 11,200 / 14,280 HP shared pool; speed scales with remaining HP (Classic 8 mph at >=75% to 17 mph at <10%; Expert 12 to 41 mph in 10 steps); The Hungry gain damage 30/45/60 (Classic) as the Wall is damaged, so kill them first ([Wall of Flesh](https://terraria.wiki.gg/wiki/Wall_of_Flesh)).
- Enemies in higher modes get new AIs, not only stat multipliers ([Expert Mode](https://terraria.wiki.gg/wiki/Expert_Mode)).

## Feel
- Instant-feedback digging and fast-swapping toolbar; criticism at launch: no PC tutorial, intricate crafting, weak mechanic explanations ([Wikipedia](https://en.wikipedia.org/wiki/Terraria)).
- Boss arenas are player-built (WoF wiki advises a 1000-block platform bridge; platforms let you drop and pass projectiles) ([Wall of Flesh](https://terraria.wiki.gg/wiki/Wall_of_Flesh)). Player-built arena is part of the feel.
- Input forgiveness and invincibility frames: details not fetched (recall: roughly 40 ticks of i-frames after hit).

## Primitives to steal
1. **Readiness-gated spawns.** Rule: boss auto-spawn requires HP >= 200, defense >= 11, 4 NPCs, then 1/3 chance at dusk. Why: the world escalates when the player is ready. Not when: players cannot see the gate.
2. **Boss-defeat flips world state.** Each kill unlocks NPCs, events, ore tiers. Why: progression is felt in the world, not a number. Not when: linear levels.
3. **NPC housing economy.** Valid house + happiness gives prices 75% to 150% buy and 67% to 133% sell via biome and neighbor preferences ([NPCs](https://terraria.wiki.gg/wiki/NPCs)). Why: base building has a measurable payoff. Not when: building is out of scope.
4. **Difficulty as scalar with defense rescaling.** One factor f changes how much defense matters (0.5 / 0.75 / 1) so armor stays relevant at higher modes. Why: avoids pure HP bloat. Not when: no armor stat.
5. **HP-scaled boss speed** (WoF speed steps by HP thresholds) to make execution pressure rise; Not when: arena is small.
6. **Memoryless reforge gamble** with a visible odds table and cost = 1/3 value. Why: sink plus chase. Not when: the target audience hates RNG.

## What the designers said
- Spinks on Minecraft: it "isn't a game anymore, it's a genre"; he called free updates "the right thing to do" ([Wikipedia](https://en.wikipedia.org/wiki/Terraria), secondhand, no original interview read).
- Spinks said in 2021 demand for content made it "hard to move on" ([Wikipedia](https://en.wikipedia.org/wiki/Terraria)).
- No GDC talk or long interview could be fetched (search budget exhausted); design intent above is inferred from rules.

## Sources
- https://en.wikipedia.org/wiki/Terraria
- https://terraria.wiki.gg/wiki/Defense
- https://terraria.wiki.gg/wiki/Progression
- https://terraria.wiki.gg/wiki/Expert_Mode
- https://terraria.wiki.gg/wiki/Eye_of_Cthulhu
- https://terraria.wiki.gg/wiki/Classes
- https://terraria.wiki.gg/wiki/NPCs
- https://terraria.wiki.gg/wiki/Wall_of_Flesh
- https://terraria.wiki.gg/wiki/Journey_Mode
- https://terraria.wiki.gg/wiki/Modifiers
