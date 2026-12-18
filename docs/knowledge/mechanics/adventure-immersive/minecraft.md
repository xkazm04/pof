# Minecraft (2011 full release; alpha 2009, Mojang)

## Core loop and session shape
- Gather, craft, build shelter, survive the night, push to the next material tier. Notch's prototype lineage: RubyDung (Dwarf Fortress / RollerCoaster Tycoon influence), then Infiniminer (April 2009) supplied the first-person blocky mining look; Notch wanted RPG elements on top ([Wikipedia](https://en.wikipedia.org/wiki/Minecraft)).
- Survival mode came with monsters spawning in darkness; death drops the inventory, recoverable for 5 minutes before despawn; bed/anchor sets the respawn ([Wikipedia](https://en.wikipedia.org/wiki/Minecraft)).
- Beta 1.8 (2011-09-14) replaced direct food-healing with a hunger bar and added sprinting/crits; 1.0 (2011-11-18) added the End and the Ender Dragon as a stated finish line ([Wikipedia](https://en.wikipedia.org/wiki/Minecraft)).
- Session shape: day (build/mine) -> dusk pressure (mobs) -> shelter/sleep; the goal is chosen by the player, with a soft end boss.

## Abilities and player possibilities
- Verbs: mine, place, craft, smelt, fight, trade, farm, breed, enchant, brew. One block at a time is deliberately kept as the building unit to encourage cooperation (Bergensten, [Yahoo interview](https://www.yahoo.com/news/exclusive-minecraft-luminary-jens-bergensten-140019432.html)).
- Resources gate by tool tier: Stone pickaxe mines iron/copper/lapis; Iron mines diamond/emerald/gold/redstone; Diamond mines obsidian and ancient debris ([minecraft.wiki Tiers](https://minecraft.wiki/w/Tiers)).
- Risk/reward is opt-in: hunger exhaustion costs per action (sprint 0.1/m, jump 0.05, sprint-jump 0.2, attack 0.1, break block 0.005) trade speed against food ([minecraft.wiki Hunger](https://minecraft.wiki/w/Hunger)).
- Mastery ceiling comes from systems composing (redstone, farms, villager economies), not from the combat verbs.

## Progression and balancing
- Tool tiers (durability / mining efficiency): wood 59/2, gold 32/12, stone 131/4, copper 191/5, iron 250/6, diamond 1561/8, netherite 2031/9 ([Tiers](https://minecraft.wiki/w/Tiers)). Gold is fast but fragile, so the tier ladder is not a single axis.
- Sword/pick attack damage steps: pickaxe 2/3/3/4/5/6 for wood/stone/copper/iron/diamond/netherite ([Tool](https://minecraft.wiki/w/Tool)).
- Difficulty is a modifier, not a different game: Easy damage = min(D, 0.5D+1), Normal D, Hard 1.5D; starvation stops at 10 HP on Easy, 1 HP on Normal, kills on Hard; zombie villager conversion 0/50/100% ([Difficulty](https://minecraft.wiki/w/Difficulty)).
- Regional difficulty (0 to 6.75) grows with time played in a chunk: ChunkFactor = inhabited time / 3,600,000 ticks (50 h) capped at 1; DaytimeFactor grows from day 3 to day 63; result 0.75 + factors, x2 Normal, x3 Hard. So a long-lived base gets nastier ([Difficulty](https://minecraft.wiki/w/Difficulty)).
- Regen: 1 HP per 80 ticks while hunger >= 18; at 0 hunger lose 1 HP per 80 ticks; sprint disabled at hunger <= 6; exhaustion 4.0 consumes 1 saturation/hunger ([Hunger](https://minecraft.wiki/w/Hunger)).

## Story and quest design
- No authored quest line. The only authored arc is the End: dragon kill opens the exit portal, then the End Poem (~1,500 words, Julian Gough) plays over the credits ([Wikipedia](https://en.wikipedia.org/wiki/Minecraft)).
- Java Advancements (127: 16 Minecraft, 23 Nether, 9 End, 48 Adventure, 31 Husbandry) act as an optional guidance tree: a tab shows only after the first advancement, unlocked nodes reveal ancestors plus up to 2 ahead, 9 are hidden ([Advancement](https://minecraft.wiki/w/Advancement)).
- Raids are the repeatable story-like event: Bad Omen -> Raid Omen -> waves (3/5/7 on Easy/Normal/Hard, +1 at Omen II+); win grants Hero of the Village discounts ([Raid](https://minecraft.wiki/w/Raid)).

## Enemy and opponent intelligence
- Spawning: Overworld hostile needs light <= random(0..7); none within 24 blocks of the player; instant despawn beyond 128; Java monster cap 70 scaled by loaded chunks / 289 ([Mob spawning](https://minecraft.wiki/w/Mob_spawning)).
- Creeper: chases within 16 blocks (14 if you sneak), starts fuse within 3 blocks, fuse 30 ticks (1.5 s), cancels if you get 7 blocks away with line of sight; explosion power 3 (charged 6); regular max damage 22.5/43/64.5 HP on Easy/Normal/Hard in Java; flees cats within 6 blocks ([Creeper](https://minecraft.wiki/w/Creeper)).
- Ender Dragon: 200 HP, about 75% damage reduction unless head is hit; states guarding, strafing, perching (1/(3+living crystals) chance), breath x4 then takeoff; each crystal heals 2 HP/s and breaking one deals 10 HP and triggers a fireball; perched damage over 50 HP forces takeoff ([Ender Dragon](https://minecraft.wiki/w/Ender_Dragon)).
- Illagers were made because the game lacked mobs with "their own agenda or purpose"; Evoker summons are a deliberate attack pattern ([Yahoo](https://www.yahoo.com/news/exclusive-minecraft-luminary-jens-bergensten-140019432.html)).
- Raid composition escalates: pillagers every wave, vindicators from wave 1-2, ravagers from wave 2-3, witches from wave 3 ([Raid](https://minecraft.wiki/w/Raid)).

## Feel
- Feedback is diegetic and simple: creeper swell and hiss are the telegraph; low-level mobs have 1.5 s fuse for reaction window.
- Beta 1.8 added sprint and critical hits to make movement and melee read better ([Wikipedia](https://en.wikipedia.org/wiki/Minecraft)). Hunger-gated sprint is the soft stamina system.
- Advancements show as toasts (standard/goal/challenge distinguished by frame shape and color) ([Advancement](https://minecraft.wiki/w/Advancement)).

## Primitives to steal
1. **Inhabited-time difficulty.** Rule: local difficulty rises with total ticks players spend in an area (cap 50 h) and with world age (day 3 to 63). Why: pressure follows investment, not a menu. Not when: you want a fixed-tuned campaign or a competitive game.
2. **Light-gated spawn rule.** Monsters spawn only where light <= random(0..7), never within 24 blocks, despawn beyond 128. Why: players solve danger by building (torches) so the fix is the gameplay. Not when: spawn must be authored per encounter.
3. **Opt-in challenge: "bad things happen, but technically the player's fault"** ([GamesRadar](https://www.gamesradar.com/games/open-world/minecraft-devs-want-to-avoid-treating-players-in-a-way-that-feels-unfair-so-mojangs-guiding-principle-is-that-bad-things-happen-but-theyre-technically-the-players-fault)). Why: losses feel earned. Not when: onboarding for very young players.
4. **Gated tool tiers with non-monotone stats** (gold fast/fragile). Why: the ladder gives goals while still leaving trade-offs. Not when: a small build space.
5. **Telegraphed suicide enemy** (creeper 1.5 s fuse, 3-block trigger, 7-block cancel, cat repulsion). Why: forces positioning and gives a counter. Not when: no destructible terrain to give the threat stakes.
6. **Boss as state machine with a heal source to attack** (crystals heal 2 HP/s, 10 HP on break; perch gives a damage window with a 50 HP stagger cap).

## What the designers said
- Bergensten: ideas are tried loosely, "sometimes they explode"; he prefers discovery by surprise ("it's really boring to look for them") and growing "slowly in all directions" ([Yahoo](https://www.yahoo.com/news/exclusive-minecraft-luminary-jens-bergensten-140019432.html)).
- Bergensten on balance: avoid making fights harder only with damage/health; prefer enemies attacking from several directions so they do not stay put; "I'm not a fan of options" ([Yahoo](https://www.yahoo.com/news/exclusive-minecraft-luminary-jens-bergensten-140019432.html)).
- Mojang guiding principle on fairness, paraphrased from headline only; full article not readable ([GamesRadar](https://www.gamesradar.com/games/open-world/minecraft-devs-want-to-avoid-treating-players-in-a-way-that-feels-unfair-so-mojangs-guiding-principle-is-that-bad-things-happen-but-theyre-technically-the-players-fault)).

## Sources
- https://en.wikipedia.org/wiki/Minecraft
- https://minecraft.wiki/w/Difficulty
- https://minecraft.wiki/w/Mob_spawning
- https://minecraft.wiki/w/Tiers
- https://minecraft.wiki/w/Tool
- https://minecraft.wiki/w/Hunger
- https://minecraft.wiki/w/Ender_Dragon
- https://minecraft.wiki/w/Creeper
- https://minecraft.wiki/w/Raid
- https://minecraft.wiki/w/Advancement
- https://minecraft.wiki/w/Villager
- https://www.yahoo.com/news/exclusive-minecraft-luminary-jens-bergensten-140019432.html
- https://www.gamesradar.com/games/open-world/minecraft-devs-want-to-avoid-treating-players-in-a-way-that-feels-unfair-so-mojangs-guiding-principle-is-that-bad-things-happen-but-theyre-technically-the-players-fault (headline only)
