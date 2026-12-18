# The Banner Saga (2014, Stoic)

Depth note: only 5 pages could be read (web search budget ran out mid-lane). No GDC talk or postmortem was reachable, so combat-number detail is thin. Items marked (recall) are unverified.

## Core loop and session shape
- Alternating loop: caravan travel (text events, choices, supply upkeep) then a turn-based tactical battle on a grid, repeated across a story planned as a trilogy ([Steam](https://store.steampowered.com/app/237990/The_Banner_Saga/), [WP](https://en.wikipedia.org/wiki/The_Banner_Saga)).
- You are one person in a caravan of hundreds, so your decisions are not the final word; keeping everyone happy and supplies full is possible but not everyone can be satisfied ([GameInformer](https://www.gameinformer.com/games/the_banner_saga/b/pc/archive/2013/12/30/chatting-the-banner-saga-design-with-ex-bioware-developer.aspx)).
- No looting, no buying items, no reloading after defeat; the team wanted players to live with losses ([WP](https://en.wikipedia.org/wiki/The_Banner_Saga)).
- Two playable groups follow separate stories that later merge ([WP](https://en.wikipedia.org/wiki/The_Banner_Saga)).

## Abilities and player possibilities
- Over 25 playable characters, two races (human, varl), 7 classes, each with upgrade options ([Steam](https://store.steampowered.com/app/237990/The_Banner_Saga/)).
- Each unit has one passive (usually defines the class), one active that costs willpower, and one equipped item acting as a second passive ([GameInformer](https://www.gameinformer.com/games/the_banner_saga/b/pc/archive/2013/12/30/chatting-the-banner-saga-design-with-ex-bioware-developer.aspx)).
- Willpower is a finite resource spent for bonus damage, extra movement, or the active ability. Most actives are built to combine with other characters; example: Raider shield wall gives armor to nearby allies and self (same source).
- The team capped each character at two abilities because playtesters were overwhelmed by strength/armor/willpower plus two abilities (same source).
- Build space is party composition (who you bring and who survives) more than itemization, since there is no loot (WP).

## Progression and balancing
- Strength is both health and attack damage, so wounded units hit softer; this was a deliberate anti-death-spiral choice (GameInformer).
- Armor must be broken before damage reduces strength; the sources say armor exists to blunt the spiral (GameInformer, [prior note](../tactics-cards.md)).
- Combat has no random chance, so late battles are tense as beaten-up units fight for final kills (GameInformer).
- Exact damage formula and armor-break numbers: not retrieved. (recall) armor break is subtracted from armor before strength is hit and the stat is reduced by exertion; treat as unverified.
- Sequel response to criticism of slow combat and low variety: new enemy types, buffs, more win conditions ([WP BS2](https://en.wikipedia.org/wiki/The_Banner_Saga_2)).

## Story and quest design
- Choices happen only at specific moments and carry forward; the game refuses reloads so outcomes stick ([WP](https://en.wikipedia.org/wiki/The_Banner_Saga)).
- Survival story of a whole civilization after the gods died; characters are not permanent and can be killed or act independently; Game of Thrones cited as inspiration for killing characters (GameInformer).
- Choices from game 1 affect game 2 ([WP BS2](https://en.wikipedia.org/wiki/The_Banner_Saga_2)); trilogy progress carries over ([Steam](https://store.steampowered.com/app/237990/The_Banner_Saga/)).
- Decisions are tied to travel, conversation, and combat, not only dialogue (Steam).

## Enemy and opponent intelligence
- Enemies obey the same Strength/Armor/Willpower rules as the player (GameInformer via prior note). Behaviour trees, target priority: not retrieved.
- Reviews criticized limited enemy variety and repetitive encounters ([WP](https://en.wikipedia.org/wiki/The_Banner_Saga)); the sequel added objectives and enemy abilities (WP BS2).

## Feel
- Hand-drawn 2D animation, art inspired by Eyvind Earle, score by Austin Wintory ([GameInformer](https://www.gameinformer.com/games/the_banner_saga/b/pc/archive/2013/12/30/chatting-the-banner-saga-design-with-ex-bioware-developer.aspx), [Steam](https://store.steampowered.com/app/237990/The_Banner_Saga/)).
- Criticized: unclear explanation of mechanics, no manual save ([WP](https://en.wikipedia.org/wiki/The_Banner_Saga)).
- Early testers at Fantastic Arcade 2012 found the FFT-like first system unwieldy, so Stoic built its own, after prototyping with chess (WP).

## Primitives to steal
1. **HP-is-damage** - one stat is both health and attack. Why: wounded units hit weaker, which makes damage a tradeoff rather than a snowball. When not: you want glass-cannon archetypes.
2. **Armor layer before health** - a separate soak stat that must be broken first, giving a readable two-step kill and a way to open a target for allies. When not: very short fights.
3. **Two-ability cap** - one passive + one active per unit to stay legible. When not: build-crafting games.
4. **Irreversible choice moments** - choices at defined beats, no reload. Why: weight. When not: when the player lacks information to choose.
5. **Caravan as a shared resource pool** - supplies and morale are a population-level budget that choices spend. When not: small-cast stories.

## What the designers said
- Wounded allies deal less damage by design to avoid a death spiral, and the cast is deliberately killable ([GameInformer](https://www.gameinformer.com/games/the_banner_saga/b/pc/archive/2013/12/30/chatting-the-banner-saga-design-with-ex-bioware-developer.aspx)).
- Caravan play is like "trying to steer a boat in stormy weather" (same source).

## Sources
- [GameInformer 2013](https://www.gameinformer.com/games/the_banner_saga/b/pc/archive/2013/12/30/chatting-the-banner-saga-design-with-ex-bioware-developer.aspx)
- [Wikipedia: The Banner Saga](https://en.wikipedia.org/wiki/The_Banner_Saga)
- [Wikipedia: The Banner Saga 2](https://en.wikipedia.org/wiki/The_Banner_Saga_2)
- [Wikipedia: The Banner Saga 3](https://en.wikipedia.org/wiki/The_Banner_Saga_3)
- [Steam store page](https://store.steampowered.com/app/237990/The_Banner_Saga/)
