# Clash of Clans (2012, Supercell)

## Core loop and session shape
- Three interlocking parts: collect resources, build/train, battle; their weight shifts with the player's current goal, which yields resource-heavy vs battle-heavy playstyles [DoF](http://www.deconstructoroffun.com/blog//2012/09/clash-of-clans-winning-formula.html).
- Production is automatic and capped: mines and collectors fill until storage is full, then stop; the player returns, taps everything, spends, queues timers, leaves. Fast early fills pull new players back often; push notifications announce finished builds [DoF].
- The first ~5 minutes are a scripted flow: goblin attack, cannon defense, counter-attack, build phase, second attack; then pace slows and achievements appear [DoF].
- Attacks last up to 3 minutes and are rated on a 3-star scale [Wikipedia](https://en.wikipedia.org/wiki/Clash_of_Clans). Whole session = harvest, upgrade queue, 1-2 raids.
- Built in about six months; inspirations Backyard Monsters and Travian; single-player goblin map added after focus tests because the game was multiplayer-only [Wikipedia]. Roughly two months of Canada-only soft launch [MobileGamer](https://mobilegamer.biz/ten-years-of-clash-of-clans-milestones-missteps-and-barbarian-drool/).
- GDC 2015 framing: a game lives through Foundation (create-play-improve, prove the core), Expansion (grow, enrich, reinforce: troops, Android, Japan), Maturation (innovate, balance, challenge: Clan Wars, heroes, rework old troops) [GDC 2015 slides](https://archive.org/download/GDC2015Collaros_201610/GDC2015-Collaros.pdf).

## Abilities and player possibilities
- Verbs: design a base layout (walls, traps, defenses, storages), compose an army under camp housing space, time spells and hero abilities, join clans (up to 50 members), donate troops, fight wars [Wikipedia].
- Roster: 18 barracks troops and 12 dark-barracks troops; heroes unlock at Town Hall 7, Super Troops at TH11 (max two active); Dark Elixir unlocks at TH7 [Wikipedia].
- Housing space ties unit tier to economy: stronger units take more camp space, so camp upgrades gate army size, which ties back to the HQ [DoF]. Since July 2022 training costs nothing; camp space is the limit [Wikipedia].
- Defense kit examples (early values): cannon range 9, ground only; archer tower range 10 hits air; mortar range 11, one shell per 5 s, splash radius 1.5 tiles; air defense range 10, air only; wizard tower range 7; air sweeper 120-degree arc, 15-tile reach, one per village [LowEndMac](https://lowendmac.com/2015/introduction-to-clash-of-clans-part-4-defenses/). Walls: 25 sections at TH2 up to 250 at TH9; HP 300 (wood) to 2,000 (L6) [LowEndMac].
- Builders cap parallel upgrades: start with 1 builder per Wikipedia (2 in 2012 per DoF), up to 5 via gems, a sixth from Builder Base challenges [Wikipedia]. Spring Trap rework targets the single largest-housing troop in range and launches only troops at or below its capacity [Supercell ranked notes](https://supercell.com/en/games/clashofclans/blog/release-notes/get-ready-for-ranked-update).
- Supercell stated values: Depth (many competitive strategies coexist, nothing set in stone), Meaningful Progression (new options, not raw power; each troop its own role), Social Play, plus playstyle diversity across looting, trophy pushing, and wars [Supercell design values](https://supercell.com/en/games/clashofclans/blog/news/fpo-clash-of-clans-design-values/).
- Mastery ceiling: attack planning (funnel, tank, then payload), layout design against known attacker AI, war sequencing.

## Progression and balancing
- Costs and times grow sharply at later levels; low early. HQ (Town Hall) level caps every other building's level; HQ upgrades are very expensive in Gold, needing big Gold storages which cost Elixir. Cross-dependency: gold mines need Elixir to upgrade and the reverse, so players cannot focus on one building [DoF].
- Early builder pricing (2012): third builder $5, fourth $10 [DoF]. Time becomes the paid gate once timers reach days; early timers are short enough that free gems cover them and form the habit [DoF].
- Loot formula: loss = (storage loss + collector loss) x loot penalty + treasury loss [Dusk](https://clashguideswithdusk.net/2017/03/how-the-loot-system-works/).
- Storage loss by Town Hall (2017 table): TH5/6 20% (max 200k), TH7 18% (250k), TH8 16% (300k), TH9 14% (350k), TH10 12% (400k), TH11-12 10% (450k); you can never lose more than the cap even with more stored [Dusk]. Collectors yield 50% of contents with no cap; drills 75%; treasury 3%, unaffected by the penalty [Dusk].
- Loot penalty for attacking down: 1 TH lower 20%, 2 lower 50%, 3 lower 75%; none for same or higher [Dusk]. The 2025 ranked update keeps the penalty and adds a bonus for attacking higher [Supercell ranked notes].
- Shield: 2012 analysis says new players are shielded for days and a lost defense reactivates shield for hours; villages get attacked 1-3 times per day [DoF]. A 2014 analysis gives 16 hours per attack and a 20% cap at TH1-5 [Draganov](https://www.gamedeveloper.com/business/clash-of-clans-vs-boom-beach-part-2-the-habit). Current rules: Magic Shield 8 hours after an attack in regular battles; revenge window 12 hours against a snapshot (Shadow Base) [Supercell ranked notes]; the 2025 coverage says the shield triggers when at least 30% of loot is stolen [PocketGamer](https://www.pocketgamer.com/clash-of-clans/matchmaking-update-2025).
- Clan Capital raid weekend: Friday to Monday, 5 attacks each, one bonus attack for destroying a district; 3-starring a district solo is intentionally hard so clan mates share the work [Supercell Clan Capital](https://supercell.com/en/games/clashofclans/blog/game-updates/clan-capital-raids).
- Balance lever example: Town Hall weapon upgrade levels were removed because they "were slowing down the midgame" [Supercell ranked notes].

## Story and quest design
- No story. The goblin single-player map is a tutorial/side campaign shown on a separate map from PvP [DoF].
- Meta-structure replaces plot: clan events (Clan Games Dec 2017 as a cooperative alternative to competitive wars, built mostly by one programmer), Clan War Leagues 2018, Clan Capital 2022, Builder Base 2017 (smaller, more tactical, aimed at casuals) [MobileGamer].
- Seasonal and update cadence ("playing Santa Claus four times a year") substitutes for narrative beats [Game Developer](https://www.gamedeveloper.com/game-platforms/looking-back-on-10-years-of-clash-of-clans).

## Enemy and opponent intelligence
- The opponent is a past player's layout; defenders are static buildings with fixed rules (ranges, ground/air filters, splash vs single target). The layout designer is the intelligence.
- Attacker troops have target preferences: Giants go for defenses first, then nearest building; since May 2022 ground troops measure distance to building edge/size, not center [search summary of Supercell patch notes, secondary: [Supercell balance 2022](https://supercell.com/en/games/clashofclans/blog/release-notes/balancechanges-spring2022-2) (not fetched)].
- Walls and compartments exist to break pathing: segmenting defenses limits damage from a single breach (strategy guides, secondary).
- Clan Capital terrain (water, cliffs, bridges) creates choke points; traps do not re-arm between raids [Supercell Clan Capital].
- Matchmaking is by Town Hall range and trophies; no artificial AI difficulty. Army loss on defense was cut after soft launch because players hated losing troops when attacked [MobileGamer].

## Feel
- Deploy-and-watch: after dropping troops, the player mostly observes, which keeps attack readable and short (3 min cap) [Wikipedia].
- Readability principle: units and buildings must show "why they'd be useful" at a glance (the Sneaky Goblin example); "We don't patronize our players. We give them lots of options" [Game Developer].
- Troop death and replays were explicit early focus areas in the GDC 2015 slides [GDC slides].
- Obstacles and decorations can be hidden in defender villages for clarity [Supercell ranked notes].

## Primitives to steal
- **Capped Storage Loot Cut.** Attackers take a percentage of storage, capped per Town Hall (20% down to 10%, absolute cap 200k-450k) [Dusk]. Hoarding stops paying and losses stay bearable. Not for hardcore survival or when the economy has no hoarding incentive.
- **Down-Level Loot Penalty.** 20/50/75% loss for attacking 1/2/3 tiers below you [Dusk]. Stops farming weaklings; pair with a bonus for punching up. Skip if matchmaking is already tight.
- **Post-Raid Shield + Revenge.** Shield after being raided, plus a time-limited revenge on a snapshot so the raider cannot counter [Supercell ranked notes]. Turns loss into a goal. Needs async state.
- **Builder Slot Time Gate.** Parallel upgrade slots, not just timers, are the scarce resource; slots can be sold or earned [DoF]. Not for games without session-return loops.
- **Housing-Space Army Budget.** One number caps army and prices each unit; upgrading camps is the progression lever [DoF]. Prevents unit spam and keeps composition meaningful.
- **Cooperative Persistent Damage.** Clan Capital raid damage persists to the next clan mate, 5 attacks each, so one player cannot clear a district alone [Supercell Clan Capital]. Not for solo-only games.

## What the designers said
- Lead Stuart McGaw: Supercell does not want to patronize players; simple to pick up, with depth through options [Game Developer](https://www.gamedeveloper.com/game-platforms/looking-back-on-10-years-of-clash-of-clans).
- McGaw: "there's a lot of gut feelings at this company over, like, A/B testing every possible decision"; launch lacked clan clashing, found the right Clan Wars design only in 2014 [MobileGamer](https://mobilegamer.biz/ten-years-of-clash-of-clans-milestones-missteps-and-barbarian-drool/).
- Jonas Collaros (GDC 2015): concentrate on essentials per phase, and "fine tune relentlessly" in the maturation phase [GDC 2015 slides](https://archive.org/download/GDC2015Collaros_201610/GDC2015-Collaros.pdf).

## Sources
- https://en.wikipedia.org/wiki/Clash_of_Clans
- https://www.gamedeveloper.com/game-platforms/looking-back-on-10-years-of-clash-of-clans
- https://archive.org/download/GDC2015Collaros_201610/GDC2015-Collaros.pdf
- https://supercell.com/en/games/clashofclans/blog/news/fpo-clash-of-clans-design-values/
- https://mobilegamer.biz/ten-years-of-clash-of-clans-milestones-missteps-and-barbarian-drool/
- https://www.pocketgamer.com/clash-of-clans/matchmaking-update-2025
- https://supercell.com/en/games/clashofclans/blog/game-updates/clan-capital-raids
- http://www.deconstructoroffun.com/blog//2012/09/clash-of-clans-winning-formula.html
- https://www.gamedeveloper.com/business/clash-of-clans-vs-boom-beach-part-2-the-habit
- https://clashguideswithdusk.net/2017/03/how-the-loot-system-works/
- https://supercell.com/en/games/clashofclans/blog/release-notes/get-ready-for-ranked-update
- https://lowendmac.com/2015/introduction-to-clash-of-clans-part-4-defenses/
- https://hatimhjamali.github.io/hatim-jamali-portfolio/breakdown-coc.html
