# EarthBound (1994, Ape and HAL Laboratory)

Research note: web search was unavailable, so depth comes from Wikipedia, one Shmuplations interview, and the community `ebsrc` disassembly (GitHub). The decompilation shows exact rules; enemy action selection was not found in the files fetched. `(recall)` = unverified memory.

## Core loop and session shape
- Four kids (Ness, Paula, Jeff, Poo) cross a modern-day world in oblique 2D, with no overworld map; towns are not separated from surrounding areas ([Wikipedia](https://en.wikipedia.org/wiki/EarthBound)).
- No random encounters: enemies roam the map and touching one starts the fight. Touching from behind gives a first strike (green swirl); being caught gives the enemy first strike (red swirl) with a brief dodge window (same page).
- Weak enemies are resolved automatically, and weaker monsters flee (same page).
- Money is deposited by Ness's father after each battle and withdrawn at ATMs; on game over Ness returns to the last save with half his money (same page).

## Abilities and player possibilities
- Commands: Attack, Spy (shows weaknesses), Mirror (copies an enemy), Run; PSI costs PP; turn order is speed plus a random number ([Wikipedia](https://en.wikipedia.org/wiki/EarthBound)).
- Four distinct kits (swordsman, PSI support, gadget user, PSI heavy), per-character PSI lists ([battle_psi_menu.asm exists in ebsrc](https://github.com/Herringway/ebsrc/tree/main/src/battle); kit details recall).
- Physical attack levels exist as separate actions (`level_1_attack` through `level_4_attack`, `bash`, `bash_twice`) ([ebsrc actions listing](https://github.com/Herringway/ebsrc/tree/main/src/battle/actions)).
- Reflective shields: a "SHIELD_POWER" status halves incoming physical damage and reflects half of that back, then weakens the shield; plain SHIELD only halves ([calc_damage_reduction.asm](https://raw.githubusercontent.com/Herringway/ebsrc/main/src/battle/calc_damage_reduction.asm)). Guarding halves physical damage too (same file). Stacking guard + power shield: 100 becomes 25 to the target, 12 reflected.
- Summons: the party can call for help; chance is (max - present) x 205 / max rolled on a 255 scale, called allies cannot act the round they arrive, and total sprite width must stay within 32 ([call_for_help_common.asm](https://raw.githubusercontent.com/Herringway/ebsrc/main/src/battle/call_for_help_common.asm)).

## Progression and balancing
- Level-ups raise offense, defense, HP and PP pseudo-randomly ([Wikipedia](https://en.wikipedia.org/wiki/EarthBound)).
- Rolling HP: the odometer exists because a pachinko-ball counter did not scale to high HP; the team switched around 1990 ([Wikipedia](https://en.wikipedia.org/wiki/EarthBound)). The code tracks a separate `hp_target` that is set immediately; display catches up (inference from [recover_hp.asm](https://raw.githubusercontent.com/Herringway/ebsrc/main/src/battle/recover_hp.asm), which shows no animation itself).
- A party member hit by a lethal blow can survive at 1 HP with a chance based on the attacker's Guts stat (floored by a constant); enemies cannot ([calc_damage.asm](https://raw.githubusercontent.com/Herringway/ebsrc/main/src/battle/calc_damage.asm), [Wikipedia](https://en.wikipedia.org/wiki/EarthBound)). The roll is `SUCCESS_500`; the exact scale was not confirmed.
- Variance helper: add or subtract 0 to 64 using the closer-to-centre of two byte samples, so small deviations are more likely; it is an absolute offset, not a true percentage ([25_percent_variance.asm](https://raw.githubusercontent.com/Herringway/ebsrc/main/src/battle/25_percent_variance.asm)).
- Miss chance is C/16 where C is a weapon-derived value (1 with no weapon) for players, or a per-enemy `miss_rate`; Crying or Nauseous adds 8 to the player's chance ([miss_calc.asm](https://raw.githubusercontent.com/Herringway/ebsrc/main/src/battle/miss_calc.asm)).
- Auto-win rule (exact): no auto-win if enemies got first strike; otherwise, the party's minimum Speed must be >= the enemy maximum Speed and 2 x the party's minimum Offense >= each enemy's (HP + Defense); with initiative flagged, a simulated kill order of eligible members must clear all enemies. Needs enemy count <= eligible party members, and members who are unconscious, diamondized, paralysed, nauseous, poisoned, sunstruck, or cold do not count (and mushroomized or possessed also disqualify) ([instant_win_check.asm](https://raw.githubusercontent.com/Herringway/ebsrc/main/src/battle/instant_win_check.asm)). No randomness.

## Story and quest design
- Road-trip structure: eight sanctuary melodies collected, then a final prayer-based boss (recall for the eight; Wikipedia states the final battle is resolved through love and prayer, not weapons ([Mother series](https://en.wikipedia.org/wiki/Mother_(video_game_series)))).
- Itoi wanted players to feel "distraught"; he treated the games as games first, not "big scenario scripts"; tone is deliberately goofy; many characters were modelled on real people ([Wikipedia](https://en.wikipedia.org/wiki/EarthBound)).
- Itoi made townspeople move more because static NPCs that only react when pressed feel unnatural, at a large development cost ([Shmuplations](https://www.shmuplations.com/earthbound/)).
- Towns were each made distinct; no overworld map (Wikipedia).

## Enemy and opponent intelligence
- Overworld AI is the design: visible enemies, flee-if-weak, ambush geometry (Wikipedia). Pirated copies get extra enemies and a save wipe near the end (same page), an anti-piracy use of the enemy director.
- Boss Giygas uses scripted phases and reflects damage to a random conscious party member (`RAND & 3`) in one form ([calc_damage.asm](https://raw.githubusercontent.com/Herringway/ebsrc/main/src/battle/calc_damage.asm)).
- Call-for-help is also enemy logic in battle groups (call_for_help_common.asm); per-action probability tables were not found in fetched files.

## Feel
- Rolling HP gives a window to heal or win before the counter hits zero; the small survive-at-1-HP chance (above) adds a clutch beat.
- About 200 animated battle backgrounds were made over 2 years by one artist; Itoi called them a "video drug" ([Wikipedia](https://en.wikipedia.org/wiki/EarthBound)).
- Music took 8 of the 24 Mbit cartridge; it had to be as good as radio because the world is modern ([Shmuplations](https://www.shmuplations.com/earthbound/)).
- Mother 3 later added rhythm-tap chains up to 16 taps ([Mother series](https://en.wikipedia.org/wiki/Mother_(video_game_series))), showing the series' push toward timed input.

## Primitives to steal
1. **Provable auto-win.** Skip a fight when min Speed >= max enemy Speed and 2 x min Offense >= HP + Defense per enemy (and not ambushed). Why: respects time, no hidden randomness, so it is testable. Not when: kill counts or XP-on-victory matter to later systems.
2. **Rolling HP buffer.** Apply damage to the true value immediately, animate the displayed value. Why: gives a reaction window without changing turn structure. Not when: real-time combat.
3. **Positional first strike.** Contact side decides initiative; escalate to an ambush state with a dodge window. Why: the overworld becomes tactical for free. Not when: enemies cannot be seen in advance.
4. **Guts survive-at-1.** Lethal hits can leave 1 HP for the player only. Why: mercy that feels like luck. Not when: you need tight hardcore balance.
5. **Layered defensive statuses.** Guard halves physical; shield halves; power shield reflects half of the halved. Why: three legible tiers from one operation (floor(x/2), min 1). Not when: damage numbers are small enough that min-1 floors dominate.

## What the designers said
- Itoi said Dragon Quest's appeal was feeling "I bring the world to life" and he wanted a near-first-person feel while keeping third-person strengths ([Shmuplations](https://www.shmuplations.com/earthbound/)).
- Itoi on tone: clichéd words like "love" and "justice" feel alive when interaction backs them up (same page).
- Itoi encouraged "reckless wildness" in staff ([Wikipedia](https://en.wikipedia.org/wiki/EarthBound)).

## Sources
Wikipedia EarthBound; Wikipedia Mother series; Shmuplations EarthBound; ebsrc: calc_damage.asm, calc_damage_reduction.asm, miss_calc.asm, instant_win_check.asm, call_for_help_common.asm, 25_percent_variance.asm, recover_hp.asm, enemy_select_mode.asm (no AI content), battle/ and actions/ directory listings. 11 pages read. Fandom, StrategyWiki, web.archive.org were blocked.
