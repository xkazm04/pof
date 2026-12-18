# Vampire Survivors (2022 1.0, poncle / Luca Galante)

## Core loop and session shape
- The character attacks automatically; the player only moves. Monsters damage on contact. Each level-up offers 3 or 4 weapon/passive options. After six weapons and six passives are fully upgraded, further levels give only gold or floor chicken ([Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors)).
- Sessions have a soft clock of 15, 20 or 30 minutes by stage. At the limit enemies clear and a Reaper spawns, one more each minute ([Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors), [Reaper wiki](https://vampire.survivors.wiki/w/Reaper)). Surviving the clock counts as completion and pays bonus gold.
- Gold buys permanent power-ups and unlocks characters; challenges unlock stages, weapons, characters. Endless, hyper and limit-break modes extend the loop ([Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors)).
- Origin: started 2020 in Phaser by an unemployed developer, inspired by Magic Survival (2019); about GBP 1,100 spent on assets/art/music for early access; Steam spike after YouTubers in early 2022, 30k concurrent in Jan 2022 and 70k+ the next month ([Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors)).

## Abilities and player possibilities
- Single verb: move. All depth is in the build: the 6 weapon + 6 passive slots, picked from random offers (Wikipedia above).
- Chests from bosses give 1, 3 or 5 items; most weapons evolve when fully upgraded and paired with a specific passive ([Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors)).
- Evolution table examples: Whip + Hollow Heart = Bloody Tear; Magic Wand + Empty Tome = Holy Wand; Knife + Bracer = Thousand Edge; Garlic + Pummarola = Soul Eater; Pentagram + Crown = Gorgeous Moon; Lightning Ring + Duplicator = Thunder Loop ([Evolution wiki](https://vampire.survivors.wiki/w/Evolution)).
- Evolution rules: base weapon removed, evolved weapon added, passive stays. The chest must normally drop at or after 10:00, with stage exceptions; some chests can evolve up to five weapons. Unions merge two or more maxed weapons into one and free slots; gifts add a weapon without replacing; some characters morph at level 80 with a relic ([Evolution wiki](https://vampire.survivors.wiki/w/Evolution)).
- Bracelet/Bi-Bracelet chain needs no passive; Miracle of Multiplication requires 6+ evolutions (same page). So the "pair" rule has deliberate exceptions.
- Stat layers (base / max): Might 100% / 1000%, Area 100% / 1000%, Speed 100% / 500%, Duration 100% / 500%, Amount 0 / 10 extra projectiles, Cooldown 100% / 10%, Armor 0 / 50, Preserve max 50%. Curse raises enemy speed, health, quantity and frequency. Luck raises drop and chest quality ([Stats wiki](https://vampire.survivors.wiki/w/Stats)).
- Risk/reward knob: Curse is a voluntary difficulty-for-reward dial; Revival, Reroll, Skip, Banish are meta-control resources (Stats wiki).
- Characters break rules as design jokes: Peppino stands still and enemies pile on, based on players' own "no movement" challenges ([Game Developer](https://gamedeveloper.com/design/vampire-survivors-development-sounds-like-an-open-source-fueled-fever-dream)).
- Mastery ceiling: knowing evolution pairs, banishing bad offers, positioning for pickup and kiting.

## Progression and balancing
- XP: 5 XP for level 1 to 2, then +10 per level through level 20; +13 per level for 21-40; +16 per level from 41; extra 600 XP wall at level 20 and 2,400 at 40. Cumulative about 1,805 XP at level 20, 9,886.5 at 40, 27,848 at 60 ([Level up wiki](https://vampire.survivors.wiki/w/Level_up)). Early levels come fast, so the power fantasy starts in minutes.
- Fourth option chance, owned-item offer chance and 1% Gift chance depend on Luck (same page; exact formulas did not render).
- Enemy waves: one wave per 60 seconds, each with a minimum enemy count and spawn interval. Below minimum, spawn until minimum; at or above it, one of each enemy type in the wave spawns. Periodic spawning stops at 300 live enemies; bosses and events can push to 500 ([Enemies wiki](https://vampire.survivors.wiki/w/Enemies)).
- Curse: effectiveSpawnInterval = spawnInterval / totalCurse (Enemies wiki). Luck reduces event chance: chance / totalLuck; trap cooldown is multiplied by luck.
- Enemies with "HP x Level" are scaled by the player level at spawn time and not updated afterward (Enemies wiki).
- Soft wall: Reaper has 655,350 HP multiplied by level at spawn, speed 1,200, deals 65,535 damage; it is a timer, not a fair fight, though special items can kill it ([Reaper wiki](https://vampire.survivors.wiki/w/Reaper)).
- Balance stance: single-player, dominant builds tolerated; the player's fantasy is to become absurdly strong. Content release: major mechanics free, paid DLC adds characters/weapons/stages ([GameSpot via search summary](https://www.gamespot.com/articles/vampire-survivors-2-is-unlikely-would-to-offer-something-radical-new/1100-6511982/), not opened).

## Story and quest design
- No story during play. Structure is unlock conditions: characters, stages and weapons gated behind gold and challenges ([Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors)).
- Collaboration DLC (Among Us, Contra, Castlevania, SaGa, Balatro) works as content packs of characters/weapons/stages ([Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors)).
- The tale is the run itself: scarcity of slots, a chest at the right time, the screen filling.

## Enemy and opponent intelligence
- Default behaviour is Homing: walk toward the player. Variants: Fixed Direction (Moon Rabbit, Mignotaur), Floaty wavy movement (Medusa), stationary shooters on fixed fire intervals (Twin Snakes every 2 s, Twin Demons 1.5 s, Twin Skulls 1 s), self-destruct, absorbers (Sketamari gains health of absorbed enemies), collision-ignoring ([Enemies wiki](https://vampire.survivors.wiki/w/Enemies)).
- Map events fire at the same second marks each time per stage so players can learn them; traps on pressure plates trigger random stage events (Enemies wiki).
- Bosses do not despawn when the player flees; they are teleported back on screen. They drop chests with some chance.
- Resistances (freeze, instant-kill, debuff) force build variety rather than smart AI.
- Threat is quantity plus encirclement, not intelligence.

## Feel
- Constant screen-filling feedback: gems, numbers, projectile spam; the dopamine moment is level-up and chest opening (Epic piece cited by search summary, 403 on fetch). The gambling-app background shaped the chest opening ([Game Developer](https://gamedeveloper.com/design/vampire-survivors-development-sounds-like-an-open-source-fueled-fever-dream)).
- Invulnerability after a hit: 240 ms base ([Stats wiki](https://vampire.survivors.wiki/w/Stats)). Magnet radius base 30 gives the pickup pull.
- Messy, over-saturated visuals were kept after sprites rendered at the wrong size ("very chaotic [and] messy") ([Game Developer](https://gamedeveloper.com/design/vampire-survivors-development-sounds-like-an-open-source-fueled-fever-dream)). Readability is sacrificed for spectacle; one-input control keeps it playable.

## Primitives to steal
- **Matched-Pair Evolution.** Rule: max weapon + named passive + a boss chest at 10:00 or later = evolved weapon, passive stays. Why: a visible target turns random offers into a puzzle; the exception rows keep discovery alive. Skip when runs are too short for a late-run payoff.
- **Slot Cap Plus Random Offer Menu.** 6 weapon + 6 passive, 3-4 offers per level, plus reroll/skip/banish. Why: scarcity forces choices; control resources reduce RNG frustration. Skip for deterministic skill trees.
- **Minimum-Count Wave Director.** Per 60 s wave: min enemy count and interval; refill to the minimum, otherwise one of each type; hard cap 300 (500 with events). Why: cheap, steady density that protects framerate. Skip when encounters need authored beats.
- **Reaper Timer Wall.** Unkillable-by-default chaser at the clock limit. Why: guarantees run end with no hard difficulty tuning. Skip without an opt-out (endless mode).
- **Curse as Voluntary Difficulty.** Single stat scales enemy speed/health/count/spawn rate for reward. Why: the player self-tunes. Skip if rewards do not scale.
- **Joke Characters as Rule Breakers.** One rule inverted per character (Peppino). Why: cheap replay value from player-invented challenges. Skip when core is not proven.

## What the designers said
- Galante described his method as "mercenary": grab a sprite, code an attack pattern on the spot, little concern for consistency ([Game Developer](https://gamedeveloper.com/design/vampire-survivors-development-sounds-like-an-open-source-fueled-fever-dream)).
- On the Xbox/Quest-era design, he says the structure lets the team add content and mechanics to the existing game, so a sequel would have to be "radically new" ([GameSpot, via search summary](https://www.gamespot.com/articles/vampire-survivors-2-is-unlikely-would-to-offer-something-radical-new/1100-6511982/)).
- He said playing 30 hours of story mode felt like "the tutorial", arguing roguelikes start at the fun part ([GamesRadar headline only](https://www.gamesradar.com/games/roguelike/i-felt-like-playing-30-hours-of-story-mode-was-actually-the-tutorial-too-many-rpgs-and-jrpgs-end-after-their-combat-really-gets-good-vampire-survivors-creator-says-which-is-where-the-roguelike-formula-is-so-great)).

## Sources
Fetched and read: [Wikipedia](https://en.wikipedia.org/wiki/Vampire_Survivors), [Game Developer](https://gamedeveloper.com/design/vampire-survivors-development-sounds-like-an-open-source-fueled-fever-dream), [80.lv](https://80.lv/articles/vampire-survivors-developer-on-its-design-sudden-success) (thin), [Stats](https://vampire.survivors.wiki/w/Stats), [Evolution](https://vampire.survivors.wiki/w/Evolution), [Reaper](https://vampire.survivors.wiki/w/Reaper), [Level up](https://vampire.survivors.wiki/w/Level_up), [Enemies](https://vampire.survivors.wiki/w/Enemies). Failed (403/truncated): Epic, PC Gamer, GamesRadar, PushSquare. Search summaries only: GameSpot. Weapon max level 8 not verified (omitted).
