# Diablo (1996, Condor / Blizzard North)

## Core loop and session shape
- Town hub (Tristram: shops, repair, temple heal) above a 16-level dungeon in four sets of four, each set opening after the last with stronger monsters; ~10 hour playthrough ([Filfre](https://www.filfre.net/2023/07/diablo/)). Loop: descend, click-kill, loot, decide when to go back up to sell/heal, repeat. The tension is "when to leave", deaths come from pressing luck ([Filfre](https://www.filfre.net/2023/07/diablo/)).
- Dungeon levels, set pieces, enemies and items are randomised; the original pitch called the Dynamic Random Level Generation System "the heart of Diablo" ([MCV](https://mcvuk.com/development-news/diablos-original-design-doc-reveals-beginnings-of-iconic-rpg/)). Structure is Moria's: one town over an endless random dungeon ([GameBanshee](http://www.gamebanshee.com/q94)).
- Origin: turn-based, action-point, permadeath DOS game; Blizzard asked for real time + multiplayer, the team voted for it (everyone but Brevik), and the click-to-attack prototype took "a few hours" ([PCGamesN](https://www.pcgamesn.com/diablo-series/diablo-retrospective-with-david-brevik-reveals-how-he-reluctantly-invented-the-arpg-in-a-few-hours)). Permadeath was cut for a single save slot ([Filfre](https://www.filfre.net/2023/07/diablo/)).
- Roughly 8-9 months of crunch (about 4 a.m. to midnight) for the real-time build ([PCGamesN](https://www.pcgamesn.com/diablo-series/diablo-retrospective-with-david-brevik-reveals-how-he-reluctantly-invented-the-arpg-in-a-few-hours)). The team kept a playable build ~90% of the time ([Game Developer](https://gamedeveloper.com/design/7-design-lessons-from-the-history-of-diablo)).

## Abilities and player possibilities
- Three classes: Warrior (melee), Rogue (bow), Sorcerer (spells, starts proficient) ([Filfre](https://www.filfre.net/2023/07/diablo/)). One click does move/attack/open/pick up.
- Stats gate gear (Str/Mag/Dex/Vit), level-up grants points to allocate; bad allocation can hurt later ([Filfre](https://www.filfre.net/2023/07/diablo/)). Spells come from books; spell damage scales with character level and spell level, not the Magic stat, which sets mana and book requirements ([DiabloBytes](https://www.diablobytes.com/diablo-i/mechanics/)). Example: Fire Bolt = Rnd(1,10) + slvl + Mag/8 (search snippet quoting DiabloBytes).
- Tactics: fight in doorways/corridors, kite, exploit weaknesses (skeletons take more from blunt weapons) ([Filfre](https://www.filfre.net/2023/07/diablo/)). Resistances Fire/Lightning/Magic capped at 75%; Nightmare -20%, Hell -40% to all resists ([DiabloBytes](https://www.diablobytes.com/diablo-i/mechanics/)).
- Mastery ceiling is low by design ("so easy your mom could play it", [Filfre](https://www.filfre.net/2023/07/diablo/)); depth lives in item choice and economy, not execution.

## Progression and balancing
- Player to-hit = 50 + Dex/2 + bonus + clvl - monster AC, clamped 5-95%. Monster to-hit = 30 + ToHit - playerAC/5 - 2*clvl. AC = Dex/5 + armor + shield. Melee damage = Rnd(min,max) * (1 + Str*clvl/100) + base; crits double. Block = shield% + Dex - 2*mlvl, melee only ([DiabloBytes](https://www.diablobytes.com/diablo-i/mechanics/)).
- Item level = monster level; unique monsters get +4; chests/barrels use 2*dungeon level ([Jarulf's Guide v1.62](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf), ch. 3.8). Normal monster: gold 30.3% / item 10.7% / nothing 59.0% (label order read from the PDF text, layout is ambiguous). Unique monsters always drop an item ([Jarulf](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf)).
- Magic items: prefix only 20.8%, suffix only 62.5%, both 16.7%; affix qlvl drawn from [ilvl/2, ilvl], lower bound capped at 25, so prefix and suffix can differ by at most 2x in level ([Jarulf](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf)). Uniques: highest qlvl base-matching unique wins, which makes some uniques unfindable in multiplayer ([Jarulf](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf)).
- Chest contents: small chest 0 or 1 items (50/50), chest 0-2, large chest 0-3 equal odds; 87.5% of chests roll ilvl 2*dlvl, 12.5% are "special" (potions/scrolls only) ([Jarulf](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf)). Gold per drop 5*dlvl to 15*dlvl-1, shifted by +16/+32 dlvl in Nightmare/Hell.
- XP: level 2 at 2,000, level 3 at 4,620, level 10 gap ~35%+ per level, level 25 at 4,166,200 (increase falls from 131% to 31%); multiplayer caps XP per kill ([Jarulf](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf), ch. 2). Difficulty tiers: monster level +15 Nightmare, +30 Hell; Nightmare HP = 3x+1, Hell 4x+3.

## Story and quest design
- Minimal narrative: descend and kill Diablo. Pre-scripted quests are drawn randomly from a pool each new game, mostly "kill X"/"fetch Y" guarded by monsters ([Filfre](https://www.filfre.net/2023/07/diablo/)). Tone: grittier, zombies and demons over elves ([GameBanshee](http://www.gamebanshee.com/q94)).
- Story is delivered by place and music (Matt Uelmen score, partly real instruments) rather than text.

## Enemy and opponent intelligence
- Every monster runs a small per-attack-type script; each action must finish before the next is chosen; AI ticks every 0.05 s; there is always a target ([Jarulf](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf), ch. 5.5).
- Monsters start inactive and wake when inside the player's light radius; targeting picks the nearest player using max(dx,dy) on the iso axes ([Jarulf](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf)).
- An "intelligence factor" (Intf) parametrises the script: e.g. Skeleton in melee attacks if Rnd[100] < 2*Intf+20, else delays (Rnd[10]+10-2*Intf)/20 s; approach chance 4*Intf+65%. Zombies act only with probability 2*Intf+10 per tick, giving their shamble.
- Fallen Ones retreat (2-7 squares by subtype) when a nearby monster dies, and occasionally war-cry to rally allies for 5-10 s. Scavengers/Gargoyles/Grave Diggers retreat to heal under 50% HP (Gargoyles fully heal in 3.2-6.4 s as stone). This yields cheap emergent "morale".
- All monsters regenerate about 10*mlvl/64 HP/s, so hit-and-run has limits.

## Feel
- "Click-clack" combat; team obsessed over how combat and movement feel; animation and audio carry a repetitive input ([Game Developer](https://gamedeveloper.com/design/7-design-lessons-from-the-history-of-diablo)). Loot as slot machine ([Filfre](https://www.filfre.net/2023/07/diablo/)).
- Attack speed in frames at ~20 FPS by weapon/class (Warrior sword 15, Sorcerer sword 24; [DiabloBytes](https://www.diablobytes.com/diablo-i/mechanics/)); hit recovery stuns the player, so Warriors are most poised ([Jarulf](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf)).
- Transparent TAB automap; shift to real-time reduced D&D "rounds" of 10-15 min to instant feedback ([GameBanshee](http://www.gamebanshee.com/q94)).

## Primitives to steal
- **Item-level = monster-level affix window.** Affix qlvl in [ilvl/2, ilvl] (cap 25), uniques +4 from special monsters. Why: gear tracks depth with a bounded variance and a visible reason to go deeper. Not when: you want gear independent of zone.
- **Parametrised AI script (Intf).** One action script, a few integers per monster giving act-chance, delay, approach-chance. Why: dozens of monster "personalities" from a table and trivially tunable. Not when: you need telegraph-driven duels.
- **Morale triggers.** Retreat when a neighbour dies, rally cry, heal-retreat under 50% HP. Why: cheap group tactics players read. Not when: encounters need fixed pacing.
- **Town-return risk loop.** Consumable portal/town trip as the pacing valve; the decision "leave now?" is the game. Not when: no meaningful sink to spend loot on.
- **Randomised quest deck.** Each run shuffles a pool of simple quests so replays differ. Not when: authored narrative beats must land in order.
- **Gold-cost-less accessibility ("Mom test").** One button for all interactions ([Game Developer](https://gamedeveloper.com/design/7-design-lessons-from-the-history-of-diablo)).

## What the designers said
- Brevik, on real time: he loved the sweaty-palm tension of turn-based action points, but the team voted for real time and the prototype won him over ([PCGamesN](https://www.pcgamesn.com/diablo-series/diablo-retrospective-with-david-brevik-reveals-how-he-reluctantly-invented-the-arpg-in-a-few-hours)).
- Brevik: "what was turn based in the past, Warcraft made real-time"; boss fights shouldn't be 25 rounds but may last long ([GameBanshee](http://www.gamebanshee.com/q94)).
- Kelly Johnson: real time makes wins feel visceral, "you're in the moment" ([Filfre](https://www.filfre.net/2023/07/diablo/)).

## Sources
- [Filfre](https://www.filfre.net/2023/07/diablo/), [GameBanshee](http://www.gamebanshee.com/q94), [PCGamesN](https://www.pcgamesn.com/diablo-series/diablo-retrospective-with-david-brevik-reveals-how-he-reluctantly-invented-the-arpg-in-a-few-hours), [MCV](https://mcvuk.com/development-news/diablos-original-design-doc-reveals-beginnings-of-iconic-rpg/), [Game Developer](https://gamedeveloper.com/design/7-design-lessons-from-the-history-of-diablo), [DiabloBytes](https://www.diablobytes.com/diablo-i/mechanics/), [Jarulf's Guide v1.62](https://www.purediablo.com/wp-content/uploads/2020/02/jarulf162.pdf), [PC Gamer](https://www.pcgamer.com/the-moment-the-arpg-was-born) (partial), [Game Informer](https://gameinformer.com/b/news/archive/2015/12/16/diablo-designer-dives-back-into-the-game-at-gdc-postmortem.aspx) (announcement only).
