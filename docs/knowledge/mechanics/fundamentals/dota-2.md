# Dota 2 (2013, Valve)

Lineage: Eul's 2003 Warcraft III map, then Guinsoo (added recipes and Roshan), then IceFrog from about 2005, hired by Valve in 2009 to lead the standalone ([Wikipedia: Defense of the Ancients](https://en.wikipedia.org/wiki/Defense_of_the_Ancients), [Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2)). Liquipedia, the Dota wikis and archive.org blocked fetching, so exact rule numbers come from secondary guides and are flagged.

## Core loop and session shape
- Two teams of 5; each player controls one of 128 heroes (level 1 to 30, ultimate at level 6); destroy the enemy Ancient. A river splits the map, three lanes connect opposite-corner bases, towers and barracks-spawned creep waves anchor each lane, neutral camps sit in the jungle ([Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2)).
- Matches run roughly 30 to 60 minutes ([Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2)). Session arc: lane (last-hit, harass), mid-game objective fights (runes, Roshan, towers), late-game all-in team fights.
- Loop at the micro level: farm gold/XP, convert to items and levels, convert power into map control and objectives.
- Runes spawn every few minutes and give temporary boosts such as double damage or invisibility ([Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2)): periodic, contestable pickups that pull players to known places.

## Abilities and player possibilities
- Each hero has at least four abilities; strength/agility/intelligence feed health, attack speed and mana ([Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2)). Any hero can buy any item, so build space is hero x item path, not class-locked ([same](https://en.wikipedia.org/wiki/Dota_2)).
- Items can be combined by recipes, and choosing items that suit the hero (and counter the enemy) is a key tactical decision ([Wikipedia: DotA](https://en.wikipedia.org/wiki/Defense_of_the_Ancients)). Guinsoo's recipe system kept equipment relevant as heroes grew ([same](https://en.wikipedia.org/wiki/Defense_of_the_Ancients)).
- Items add active effects that interact with every hero. Example: Lotus Orb reflects single-target spells back at the caster, so a new item reshuffles how all heroes interact; PC Gamer argues that item additions add more complexity than new heroes ([PC Gamer: Why chaos is the heart of Dota 2](https://www.pcgamer.com/uk/why-chaos-is-the-heart-of-dota-2)).
- Roles: core (farm-dependent) and support (low-gold, utility), per [Wikipedia](https://en.wikipedia.org/wiki/Dota_2). Mastery ceiling: last-hit and deny timing, creep-wave manipulation, ability sequencing, item timing, buyback decisions (recall for the full list).
- 7.00 (Dec 2016) added a Talent Tree: choices at levels 10/15/20/25 as small branching build decisions ([Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2) for the talent tree; the level breakpoints are (recall)).

## Progression and balancing
- Economy: gold comes from kills, structures and creeps; only the killer of a creep gets its gold, gold cannot be shared; dying costs some gold; denying an allied unit reduces enemy XP from it ([Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2)). Deny HP threshold (below 50% health) is (recall).
- Buyback: pay gold to respawn instantly. Cost today is net worth / 13 (rounded down; some guides give "+ base"), cooldown 480 s per hero, unavailable after Aegis revival or Reaper's Scythe death; dying again after buyback gives the full level-based respawn timer ([teamsmurf, patch 7.41f](https://teamsmurf.com/dota-2-buyback-rules/); that page is internally inconsistent on rounding and minimum). Patch 7.11 changed it from 100 + 1.5 x level^2 + 0.25 x time to 100 + networth/13, and removed the post-buyback gold penalty, because the old formula hit supports hardest ([GosuGamers](https://gosugamers.net/dota2/news/46622-understanding-patch-7-11-welcome-changes-in-disguise), [esportstales](https://www.esportstales.com/dota-2/710-to-711-comparison-of-buyback-cost-and-aoe-assist-gold)).
- Comeback gold: 7.11 changed AoE kill gold for the losing team so it depends on the dying hero's networth: (DyingHeroNetWorth x 0.026 + 70) / number of killers (single-killer term), and net-worth rank multipliers went from 1.2/1.1/1.0/0.9/0.8 to 1.2/1.05/0.9/0.75/0.6. Rationale: solo-dying supports gave the enemy too much gold ([GosuGamers](https://gosugamers.net/dota2/news/46622-understanding-patch-7-11-welcome-changes-in-disguise)).
- Roshan: respawn random in an 8 to 11 min window; health 6,000 +130/min (11,200 at 40 min), armor 30 +0.375/min, damage 75 +6/min. Drops: Aegis (extra life, expires after 5 min) every kill; Roshan's Banner from 2nd death; Cheese (2,500 HP, 1,500 mana) and Refresher Shard from 3rd death ([esports.net](https://www.esports.net/wiki/guides/dota-2-roshan/), a guide; numbers drift by patch).
- Balance philosophy: Valve's Erik Johnson says balance is tricky because losing is not fun while winners enjoy themselves, and the team never wants to lose "the amazing comeback" ([PC Gamer: Hero's Journey](https://www.pcgamer.com/heros-journey-we-visit-valve-to-get-an-inside-look-at-the-development-of-dota-2/3/); attribution to Johnson per the excerpt). Commentary (not primary) says IceFrog balances around the pro scene ([Sportskeeda search summary, page not fetched](https://sportskeeda.com/esports/the-icefrog-mystery-how-dota-2-s-master-balance-kept-game-engaging-decade)).

## Story and quest design
- No in-match story. Lore lives in hero bios and voice lines (recall). The match itself is the narrative: the comeback and the Roshan fight are authored by players. Thin section: no developer source found.

## Enemy and opponent intelligence
- The opponent is a human team; "AI" is lane creeps and neutrals. Neutrals do not fight unless provoked and respawn; Roshan scales with time ([Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2)). Towers hit enemies in their line of sight (same page).
- Bots with adjustable difficulty and behaviours such as stronger denying or harassing, meant as lane-control practice, were announced as onboarding tools ([PC Gamer: IceFrog Q&A](https://www.pcgamer.com/uk/dota-2-site-launches-with-icefrog-qa)).
- Creep aggro swap, high-ground vision and the 'creep wave as controllable AI' lane-equilibrium ideas are (recall).

## Feel
- Top-down camera, point-and-click targeting, tooltips that spell out ranges; readability of hero silhouettes and spell effects is a stated Valve concern (recall; no source fetched).
- Fast, expensive-to-miss decisions (buyback, Roshan) produce spectator moments; replay editing and commentary were designed in for community casters ([PC Gamer Q&A](https://www.pcgamer.com/uk/dota-2-site-launches-with-icefrog-qa)).

## Primitives to steal
1. **Capped-lifeline respawn (Buyback):** instant revive costs net worth / 13 with an 8 min per-player cooldown, and dying again leaves you with the full timer. Why: a late-game all-in option with a visible price; gold saved is a choice. Not when the economy is hidden or short rounds make death cheap anyway.
2. **Neutral boss with random window (Roshan):** 8 to 11 min respawn, power scales per minute, drops escalate by kill count (Aegis, then Banner, then Cheese/Refresher). Why: forces a map-wide timer fight without a fixed schedule players can solve. Not for games with no map-control layer.
3. **Last-hit/deny ownership:** gold only to the killing blow, no sharing; denying removes the enemy's reward. Why: a second skill layer inside every wave. Not for casual or controller-limited games.
4. **Comeback pay scaled by victim worth:** loser's team earns bonus gold from the dying hero's net worth with decaying rank multipliers (7.11 numbers above). Why: rubber-banding that rewards the correct play (killing the carry) and is tunable by one coefficient. Not for single-player power fantasy.
5. **Item-as-global-patch lever:** a new item changes every hero's interactions without new heroes. Why: cheap meta shifts. Not when you cannot afford the balance test matrix.

## What the designers said
- Erik Johnson (Valve): balance is tricky; they want to preserve both "the amazing comeback" and winners' fun ([PC Gamer](https://www.pcgamer.com/heros-journey-we-visit-valve-to-get-an-inside-look-at-the-development-of-dota-2/3/)).
- IceFrog: significant changes would not necessarily make the game better; evolve in small steps ([PC Gamer Q&A](https://www.pcgamer.com/uk/dota-2-site-launches-with-icefrog-qa)).
- No GDC or postmortem source was reachable; this lane is thin on primary talks.

## Sources
- [Wikipedia: Dota 2](https://en.wikipedia.org/wiki/Dota_2)
- [Wikipedia: Defense of the Ancients](https://en.wikipedia.org/wiki/Defense_of_the_Ancients)
- [esports.net Roshan guide](https://www.esports.net/wiki/guides/dota-2-roshan/)
- [teamsmurf buyback rules](https://teamsmurf.com/dota-2-buyback-rules/)
- [esportstales 7.10 to 7.11](https://www.esportstales.com/dota-2/710-to-711-comparison-of-buyback-cost-and-aoe-assist-gold)
- [GosuGamers 7.11](https://gosugamers.net/dota2/news/46622-understanding-patch-7-11-welcome-changes-in-disguise)
- [PC Gamer: Why chaos is the heart of Dota 2](https://www.pcgamer.com/uk/why-chaos-is-the-heart-of-dota-2)
- [PC Gamer: Hero's Journey p3](https://www.pcgamer.com/heros-journey-we-visit-valve-to-get-an-inside-look-at-the-development-of-dota-2/3/)
- [PC Gamer: IceFrog Q&A](https://www.pcgamer.com/uk/dota-2-site-launches-with-icefrog-qa)
