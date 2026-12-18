# World of Warcraft (2004, Blizzard Entertainment)

Coverage note: no GDC or postmortem page was reachable; rules come from the Warcraft wiki (wiki.gg), Wikipedia and a Ghostcrawler interview. Several wiki pages are flagged outdated by the wiki itself.

## Core loop and session shape
- Create a character (faction, race, class), explore, complete quests, fight monsters or players; earn XP, talents and skills, better gear; two primary and three secondary professions ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)).
- Group content: dungeons for up to 5, raids up to 40; Mythic is hardest; PvP via War Mode, battlegrounds, open world ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)). Loop at cap: raid or dungeon, loot, repeat (the gear treadmill; recall).
- Developers loved EverQuest and set out to fix its problems; quests were optional, partly to guide players and spread them across zones to avoid "player collision"; death and grouping were softened for accessibility ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)).
- Peak 12 million subscribers (Oct 2010), about 5.5 million by Sept 2015 ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)).

## Abilities and player possibilities
- Global cooldown: 1.5 s for most abilities, 1.0 s for rogues, cat-form druids and mostly monks; haste can reduce it to a floor of 0.75 s (1.0 s before Legion); some abilities are off the GCD, and since Battle for Azeroth many were moved onto it ([Warcraft wiki: Global cooldown](https://warcraft.wiki.gg/wiki/Global_cooldown)). The GCD is the central pacing rule: it caps actions per second and makes each cast a choice.
- Role triangle: tank holds a threat table, healer, damage dealer (the mechanics are in the next sections).
- Build space: class and spec, talents, gear stats, professions; resource systems such as rage or mana (recall detail).
- Loot rules shape group behaviour: Personal Loot is the dungeon default, Need Before Greed is the raid default; loot specialization (patch 5.3.0) lets players pick the spec they get items for ([Warcraft wiki: Loot specialization](https://warcraft.wiki.gg/wiki/Loot_specialization)).
- Mastery ceiling: encounter execution, cooldown planning, rotations (recall), top-end Mythic racing ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)).

## Progression and balancing
- Level caps by expansion: 60 (classic, per the Experience page), 70, 80, 85, 90, 100, 110, 120, then a level squish to 60 in Shadowlands (2020), 70, 80, 90 (2026) ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)). Total XP escalated: 4,084,700 for levels 1 to 60 in classic; about 46 million for 1 to 85 at Cataclysm; almost 100 million to level 90 after patch 5.3; a 6.0.2 squish brought level 100 to about 25 million ([Warcraft wiki: Experience](https://warcraft.wiki.gg/wiki/Experience)). Lesson: number inflation forces periodic squishes.
- Quest XP penalty when over-levelled: up to 5 levels above the quest is 100%, then 80, 60, 40, 20, 10 percent at 6, 7, 8, 9, 10+ levels above ([Warcraft wiki: Experience](https://warcraft.wiki.gg/wiki/Experience)). Gray level: mobs at or below it give no XP (level 80 character: gray at 71) (same page). Maxed characters get 10% XP from that expansion's mobs.
- Rested XP: Rest page says one bubble is 10% of current level per 16 hours in an inn/city and 64 hours elsewhere, cap 15 bubbles (150%), double XP from kills/gathering while rested, quest and exploration XP do not consume rest ([Warcraft wiki: Rest](https://warcraft.wiki.gg/wiki/Rest)). The Experience page gives different numbers (5% bubble per 8 hours, 30 bubbles), so the wiki is internally inconsistent by era ([Experience](https://warcraft.wiki.gg/wiki/Experience)).
- Quest XP converts to gold at 6 copper per XP for level 1 to 80 quests (max-level quests) ([Experience](https://warcraft.wiki.gg/wiki/Experience)).
- Loot odds: drop chance per kill is constant, cumulative odds rise (a 1% mount is about 64% to appear within 100 kills); bad-luck protection exists only for selected drops; solo raid drop 20% loot-spec-eligible per boss; bonus roll about 15% (unconfirmed) ([Warcraft wiki: Loot specialization](https://warcraft.wiki.gg/wiki/Loot_specialization)).
- Crowd-control diminishing returns (PvP): full on first use, then reduced on repeats within a reset window of about 20 s in retail (body text 50% then 75%); PvE stuns halve each application down to 1/16 without full immunity ([Warcraft wiki: Diminishing returns](https://warcraft.wiki.gg/wiki/Diminishing_returns); the page contradicts itself on the number of casts). A clean anti-lock rule.
- Death is mild: ghost run, item durability loss past level 10, "resurrection sickness" when using the spirit healer ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)).

## Story and quest design
- Quests are given by NPCs, often in chains where each unlocks the next; rewards are XP, items or money; much story is told through them ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)). Critics praised their number and rewards but disliked collection quests with low drop rates and quests hard to complete in crowded areas (same page).
- Quest hubs (exclamation-mark givers), zone arcs and raid climaxes as story peaks (recall).
- Quests were optional so players could still act freely in an open world ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)). Weakness: crowded shared spaces make "kill 10 X" fail; later instancing and phasing addressed it (recall).

## Enemy and opponent intelligence
- Threat table: damage gives 1 threat per damage; healing an ally gives 1 threat per 2 effective healing, split across NPCs that saw it; tank stances give a x5.0 multiplier (some x7.0); a non-tank must exceed the tank's threat by 10% in melee or 30% at range to pull; taunt sets threat to the top; Misdirection redirects for 4 s ([Warcraft wiki: threat](https://warcraft.wiki.gg/wiki/threat); the page is marked outdated).
- Ghostcrawler (Greg Street) in 2011: threat is not fun, hard to balance, makes damage dealers hold back abilities ("throttling"), and tanks are already busy with adds, positioning, hazards and interrupts; Dungeon Finder paired undergeared tanks with overgeared DPS. In patch 4.3 tank threat rose from three to five times damage and Vengeance began immediately ([Engadget](https://www.engadget.com/2011-08-16-dev-watercooler-ghostcrawler-discusses-massive-changes-to-threa.html)). After a few hits the target should stay on the tank.
- Aggro: mob aggro radius depends on mob and character level; leaving leash range, leaving the instance or death change targets; Feign Death clears threat for up to six minutes unless resisted ([Warcraft wiki: Aggro](https://warcraft.wiki.gg/wiki/Aggro); outdated, no formula given).
- Boss design: scripted phases, telegraphed abilities, enrage timers, add waves (recall; enrage page was a disambiguation and not read).

## Feel
- Reviewers praised the seamless world and reduced downtime; Metacritic 93 ([Wikipedia](https://en.wikipedia.org/wiki/World_of_Warcraft)). GCD gives a steady cadence; queue and cast-bar feedback (recall). Unified UI addon ecosystem filled in threat meters; Ghostcrawler said a built-in meter would add clutter and players use third-party mods out of necessity ([Engadget](https://www.engadget.com/2011-08-16-dev-watercooler-ghostcrawler-discusses-massive-changes-to-threa.html)).

## Primitives to steal
1. **Global cooldown pacing:** one shared 1.5 s lockout after most abilities, with a haste floor of 0.75 s and a small off-GCD set. Why: it caps burst, makes every press matter, and gives latency slack. Not for twitch action where animation is the cooldown.
2. **Threat table with pull threshold:** damage and healing add to a list, challengers need a 110% (melee) or 130% (ranged) lead, tanks apply a large multiplier plus a taunt. Why: lets a cheap AI rule assign a "who does the enemy hit" role in group play. Not for solo or when throttling would punish the fun (Ghostcrawler's own critique), so prefer a soft version with a guaranteed anchor after a few hits.
3. **Rested XP banking:** time away stores a doubled-XP pool capped at 150% of a level, consumed only by kills/gathering. Why: rewards irregular play, helps friends catch up. Not for short-session or competitive games.
4. **Level-gap reward falloff:** quest XP 100/80/60/40/20/10 percent by levels above, grey-level mobs give none. Why: stops farming trivial content without a hard wall. Not when the world has no level structure.
5. **Diminishing returns on crowd control:** repeat stuns shorten (PvE 1/2, 1/4... down to 1/16). Why: keeps lock-down chains from being a win button. Not for non-CC games.
6. **Constant-chance drop plus pity only where it hurts:** per-kill odds stay fixed; cumulative odds are shown (64% at 100 kills for 1%); pity added for selected drops. Why: honesty about odds. Not for gambling-adjacent monetization.

## What the designers said
- Greg "Ghostcrawler" Street: threat is not fun and it takes attention off the fight, so the team largely removed it from PvE design while keeping the tanking role ([Engadget](https://www.engadget.com/2011-08-16-dev-watercooler-ghostcrawler-discusses-massive-changes-to-threa.html)).
- Street: "it is the designer's job to make it fun"; game balance is one of the most controversial parts of any multiplayer game, and talking to the community helped ([Wikipedia: Greg Street](https://en.wikipedia.org/wiki/Greg_Street)).
- No Rob Pardo or Jeff Kaplan source was fetched.

## Sources
- [Wikipedia: World of Warcraft](https://en.wikipedia.org/wiki/World_of_Warcraft)
- [Wikipedia: Greg Street](https://en.wikipedia.org/wiki/Greg_Street)
- [Warcraft wiki: threat](https://warcraft.wiki.gg/wiki/threat)
- [Warcraft wiki: Global cooldown](https://warcraft.wiki.gg/wiki/Global_cooldown)
- [Warcraft wiki: Rest](https://warcraft.wiki.gg/wiki/Rest)
- [Warcraft wiki: Experience](https://warcraft.wiki.gg/wiki/Experience)
- [Warcraft wiki: Diminishing returns](https://warcraft.wiki.gg/wiki/Diminishing_returns)
- [Warcraft wiki: Loot specialization](https://warcraft.wiki.gg/wiki/Loot_specialization)
- [Warcraft wiki: Aggro](https://warcraft.wiki.gg/wiki/Aggro)
- [Engadget: Ghostcrawler on threat](https://www.engadget.com/2011-08-16-dev-watercooler-ghostcrawler-discusses-massive-changes-to-threa.html)
