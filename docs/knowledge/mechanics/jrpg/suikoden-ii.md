# Suikoden II (1998, Konami)

Research note: web search was unavailable, Fandom and Suikosource were blocked. Sources are Wikipedia, Hardcore Gaming 101 (Suikoden I only), and a Shmuplations designer interview. War-battle formulae and unite numbers are NOT verified. `(recall)` = unverified memory.

## Core loop and session shape
- Story advance, random encounters (up to 6 v 6 turn-based), recruit characters by short sidequests, grow a castle base, fight grid war battles at story beats ([Wikipedia](https://en.wikipedia.org/wiki/Suikoden_II)).
- Over 100 recruitable characters, 40+ usable in combat; the castle fills with them and expands available units (same page).
- Three battle types in the series: basic battle, one-on-one duel, strategic war battle ([Suikoden series](https://en.wikipedia.org/wiki/Suikoden)).
- Regular battles are the only source of XP, items and Potch (same page). Suikoden I's story ran about 15 to 20 hours and random encounters were "frequent but fast-paced" ([HG101](https://www.hardcoregaming101.net/suikoden/)).

## Abilities and player possibilities
- Party of 6; attack, runes, items; 3 rune slots per character ([Wikipedia](https://en.wikipedia.org/wiki/Suikoden_II)).
- Runes: spells come in levels with limited uses each; a level-1 Fire Rune with four slots casts four level-1 spells; some runes are unlimited or once per battle (same page). This follows the original Final Fantasy model ([HG101](https://www.hardcoregaming101.net/suikoden/)).
- Weapons: each character has one weapon, upgraded by paying a blacksmith (series trait, from the Suikoden I analysis, [HG101](https://www.hardcoregaming101.net/suikoden/)); Suikoden II towns offer weapon sharpening (Wikipedia).
- Unite attacks: combination moves between specific characters reflecting their personalities and relationships (Wikipedia). Slot, cost and damage numbers: (recall).
- Duels: three moves, Attack > Defend, Wild Attack > Attack, Defend > Wild Attack; the player guesses the opponent's move from on-screen dialogue ([Wikipedia](https://en.wikipedia.org/wiki/Suikoden_II)).
- War battles: grid-based like Romance of the Three Kingdoms or Fire Emblem; cavalry beats archers, archers beat magic, magic beats cavalry; unit leaders plus supports who add attack, defence and sometimes abilities (same page).
- Mini-games including an Iron Chef-like cooking contest; Ohta's cooking system grew to a plan of 240 foods ([Shmuplations](https://shmuplations.com/suikoden/)).

## Progression and balancing
- Fixed XP per level; XP depends on the level gap, so low-level characters catch up quickly and grinding is reduced ([Wikipedia](https://en.wikipedia.org/wiki/Suikoden_II)).
- Save transfer from Suikoden I brings returning characters at higher levels with better weapons (same page).
- War battle attrition: a unit takes up to 2 losses and retreats at the cap; its characters may be wounded or killed, and deaths in massive battles are permanent (same page).
- Murayama planned about 1.5x the original's volume but the script doubled by halfway and had to be compacted ([Shmuplations](https://shmuplations.com/suikoden/)).
- Recruit-all gating: in Suikoden I a mandatory character can occupy a slot needed for a later recruit and block an important character, fixable only by reloading ([HG101](https://www.hardcoregaming101.net/suikoden/)). Suikoden III removed time limits that II and V had ([Suikoden III](https://en.wikipedia.org/wiki/Suikoden_III)). The existence of time limits in II is stated only there.

## Story and quest design
- Riou and Jowy are childhood friends who each get half of the Rune of the Beginning, one of 27 True Runes; the rune forces them to fight until one is defeated and the halves reunite ([Wikipedia](https://en.wikipedia.org/wiki/Suikoden_II)).
- Phases: false-flag attack on the Unicorn Youth Brigade; Jowy's betrayal at Muse; the army gathers the 108 Stars; Jowy becomes a double agent and eventually king of Highland; final confrontation (same page).
- Endings: accept leadership of the allied city-states (ends the story), or refuse and face a final duel with Jowy; with all 108 Stars recruited and other conditions met, Nanami is revealed alive and the three friends reunite (same page). Completion is rewarded with an emotional reveal, not just stats.
- Jowy's early version was a rude delinquent; Murayama felt he could not be the hero's friend, so the story and face were rewritten ([Shmuplations](https://shmuplations.com/suikoden/)).
- Murayama avoided fixing Highland's image as a bad country because the conflict is about governance versus conquest (same page). Fan letters convinced him that story was the first game's main draw ([Wikipedia](https://en.wikipedia.org/wiki/Suikoden_II)).
- Recruitment is "often through short sidequests" (Wikipedia).

## Enemy and opponent intelligence
- Duel AI shows its tell: the opponent's line of dialogue hints at their next move (Wikipedia), a readable-guess design.
- Suikoden I army battles "play like rock-paper-scissors" where you predict the opponent and enemy next moves lack intel ([HG101](https://www.hardcoregaming101.net/suikoden/)); Suikoden II keeps the unit counters above.
- Series later: strategy battles on a graph with terrain bonuses and a strategist per side that grants more moves ([Suikoden III](https://en.wikipedia.org/wiki/Suikoden_III)). Suikoden II enemy AI specifics: (recall).

## Feel
- A dash button and party inventory were added in II ([Wikipedia](https://en.wikipedia.org/wiki/Suikoden_II)). Criticism: 16-bit sprites in the 3D era (same page).
- Pixel-art limits shaped design: the artist asked for simpler costumes because complex outfits did not render at small sizes ([Shmuplations](https://shmuplations.com/suikoden/)).
- "Every important scene had to have a dog" - a deliberate recurring motif (same page).

## Primitives to steal
1. **Recruit-as-collection with a base meter.** Each recruit is a small vignette; the castle visibly grows, so progress is shown spatially. Why: a long-run goal that every sidequest feeds. Not when: no cast budget for ~100 characters; mandatory-character slot collisions cause missables.
2. **Per-level rune slots.** Spells come in levels with fixed uses; runes occupy 3 slots. Why: legible resource without MP math. Not when: long dungeon marches with no rest.
3. **Relationship-keyed unite attacks.** Specific pairs unlock combination moves. Why: party choice shows relationships. Not when: dead party members would permanently lose content without warning.
4. **Duel as a read-the-tell RPS.** Three moves, one tell in dialogue. Why: boss moment that rewards attention. Not when: repeat duels with no variation.
5. **Two-loss unit attrition.** War units retreat after 2 losses and their characters can die permanently. Why: stakes on the strategic layer. Not when: players cannot predict who is at risk.
6. **Level-gap XP.** XP scales with level difference so the underlevelled catch up. Why: recruited characters become useful fast. Not when: levels are the only progression.

## What the designers said
- Murayama: "I just can't accept a character as a military strategist unless they look cool" (Shu's design) ([Shmuplations](https://shmuplations.com/suikoden/)).
- Murayama: fan letters showed story was the draw of the first game, so story became the sequel's focus ([Wikipedia](https://en.wikipedia.org/wiki/Suikoden_II), paraphrase).
- Murayama on Nanami: early order "Don't make her too cute" ([Shmuplations](https://shmuplations.com/suikoden/)).

## Sources
Wikipedia Suikoden II; Wikipedia Suikoden; Wikipedia Suikoden III; Wikipedia Eiyuden Chronicle (no design detail); HG101 Suikoden; Shmuplations Suikoden. 6 pages read. Suikosource (bot wall), Fandom blocked.
