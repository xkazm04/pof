# Final Fantasy VII (1997, Square)
> Deep pass 2026-12-18. Sources fetched and read: 6. Failed or empty: ff7citadel clipping page (image data only), a GameFAQs enemy-mechanics text mirror (404), Limit Break flat-wiki page (404). Critical and defense formulas not verified.

## Core loop and session shape
- ATB battles, 3D field exploration (a series first), a world map unlocked by vehicles, chocobos reaching otherwise inaccessible spots, and short story-linked event minigames with special controls ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)).
- Structure: Midgar opening, chase of Sephiroth across the planet, Jenova revelation, Cloud's amnesia arc rebuilt in the Lifestream sequence, then the Meteor finale ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)).
- Production: began 1994 as a 2D SNES game, paused to help finish Chrono Trigger, restarted 1995 in 3D on PlayStation, chosen mainly for CD-ROM capacity; estimated US$40M, 100 to 150 staff versus a typical ~20 ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)).
- Kitase named load times as a key problem; the team innovated to mask loads entering/leaving battle and movies ([PlayStation Blog](https://blog.playstation.com/2021/09/17/final-fantasy-vii-yoshinori-kitase-on-the-highs-and-lows-of-creating-the-timeless-playstation-classic/)).

## Abilities and player possibilities
- **Materia:** orbs attach to equipment slots to grant spells, summons, commands or stat boosts; each levels on its own track; combining orbs produces new effects ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)). Proposed by Sakaguchi; early name "spheres" (Nomura per one Famitsu account), renamed so children would grasp it (attribution disputed) ([search summary of Famitsu/Kitase interviews](https://thelifestream.net/?p=16677), not fetched).
- Because magic lives in the orb rather than the character, any character can fill any role; this is the opposite of FFVI's permanent learning (recall comparison; FFVI side verified in [Caves of Narshe](http://www.cavesofnarshe.com/ff6/espers.php)).
- **Mastery loop:** AP levels materia; double and triple growth equipment speeds it; mastering a materia spawns a fresh copy, and the old piece sells for about 1.4 million gil ([Wikibooks FFVII training](https://en.wikibooks.org/wiki/Final_Fantasy_VII/Characters/Training)). Zero-growth gear is a trap for levelers (search summary of [Giant Bomb/Jegged](https://jegged.com/Games/Final-Fantasy-VII/Side-Quests/Ultimate-Weapons.html), not fetched).
- **Limit Breaks:** character-specific, charged by taking hits ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)). Nomura is credited with the Limit Break idea ([RPGSite/Famitsu](https://www.rpgsite.net/news/1625-final-fantasy-vii-15th-anniversary-development-discussion-with-tetsuya-nomura-yoshinori-kitase-and-kazushige-nojima)). Unlock ladder: first break of a level after about 80 kills, second by using the first 6 to 10 times, level-4 breaks need a character-specific item; Cait Sith has only 2 levels and no ultimate; Hyper status fills the meter faster ([Wikibooks](https://en.wikibooks.org/wiki/Final_Fantasy_VII/Characters/Training)).
- **Build space:** weapon/armor slots with linked pairs, 3 party members, materia colour families (recall).
- **Mastery ceiling:** multi-materia combos (e.g. summon/steal or counter chains) and morph/stat farming; Strength Sources and enemy morphs raise stats ([Wikibooks](https://en.wikibooks.org/wiki/Final_Fantasy_VII/Characters/Training)).

## Progression and balancing
- **Damage pre-defense formulas** (Power = attack power, Stat = Attack or Magic, Level = attacker level) ([FF7 flat wiki](https://ff7-mods.github.io/ff7-flat-wiki/FF7/Battle/Damage_Calculation)):
  - Physical X1: (Power/16) x (Stat + [(Level+Stat)/32] x [(Level x Stat)/32]).
  - Magical X2: (Power/16) x ((Level+Stat) x 6).
  - Fixed-percent forms: current HP x Power/32 (X3), max HP x Power/32 (X4).
  - Variance: multiply by a random 3841 to 4096, divided by 4096 (about 93.8% to 100%).
  - Status adjustments: a multiplier term adds 1 each for conditions like Near-Death, Poison, Sadness, Silence, Slow, Darkness, and 2 for Death Sentence ([same](https://ff7-mods.github.io/ff7-flat-wiki/FF7/Battle/Damage_Calculation)).
  - Physical damage grows with a level x stat cross-term, so it scales superlinearly; magic scales linearly with (Level+Stat). That asymmetry is why materia-based builds dominate late.
- **AP/EXP economics late-game:** Sea Worms 200 AP / 1,300 EXP / 5,000 gil; Magic Pots 1,000 AP / 8,000 EXP; Movers 800 AP / 30,000 gil each ([Wikibooks](https://en.wikibooks.org/wiki/Final_Fantasy_VII/Characters/Training)). Grind spots are designed and visible.
- Level-up thresholds and growth tables not verified; (recall) levels scale stats with randomized growth curves per character.
- Difficulty (recall): moderate; mastery of materia trivializes the main story, optional Weapons are the real check.

## Story and quest design
- Nomura proposed killing a heroine; Aerith was chosen for maximum impact; Tifa was added as a second heroine; Sakaguchi wanted the theme to include death ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)). Kitase wanted the death sudden and empty, not dramatic; a plan to kill most of the cast was vetoed by Nomura ([same](https://en.wikipedia.org/wiki/Final_Fantasy_VII)).
- Production moved to Kitase, who redid the plot with Nomura and asked Nojima for a mysterious story; Nojima joined after the main character settings were done ([RPGSite](https://www.rpgsite.net/news/1625-final-fantasy-vii-15th-anniversary-development-discussion-with-tetsuya-nomura-yoshinori-kitase-and-kazushige-nojima)).
- Memory as structure: Cloud's identity is reconstructed in an unreliable-narrator sequence ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)).
- Told through play: super-deformed field models plus normal-scale battle models, chosen by Sakaguchi to improve cutscene expression ([RPGSite](https://www.rpgsite.net/news/1625-final-fantasy-vii-15th-anniversary-development-discussion-with-tetsuya-nomura-yoshinori-kitase-and-kazushige-nojima)); event minigames carry plot beats ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)).
- Extensive FMV cutscenes widened storytelling; Kitase says many characters were given their own arcs; Vincent is his favourite ([PlayStation Blog](https://blog.playstation.com/2021/09/17/final-fantasy-vii-yoshinori-kitase-on-the-highs-and-lows-of-creating-the-timeless-playstation-classic/)).

## Enemy and opponent intelligence
- Every enemy has scripted AI, divided into sections: Initialize, Main, General/Death/Physical/Magical Counter, Pre-Action Setup, and eight Custom Events that run only when another script calls them ([FF7 flat wiki, Battle Scenes](https://ff7-mods.github.io/ff7-flat-wiki/FF7/Battle/Battle_Scenes)).
- Initialize runs for players, then enemies, then formation, before battle; Pre-Action Setup runs on all participants before any action ([same](https://ff7-mods.github.io/ff7-flat-wiki/FF7/Battle/Battle_Scenes)).
- Enemy data carries up to 32 attacks, up to three used when manipulated or berserked, plus row cover flags: a back-row target shares a cover flag with a living front-row enemy, so it is shielded from short-range hits ([same](https://ff7-mods.github.io/ff7-flat-wiki/FF7/Battle/Battle_Scenes)).
- Counters are scripted rather than equipment-based; a boss counters by AI command even when the player has no Counter materia (search summary of the FF wiki Sephiroth page, not fetched).
- Behaviour detail (phase gimmicks, HP-threshold changes, Weapon bosses) is (recall).

## Feel
- ATB with time-slowing Wait mode (recall) and cinematic summon/limit camera sequences; Kitase notes the team spent effort so battle and movie transitions do not feel long ([PlayStation Blog](https://blog.playstation.com/2021/09/17/final-fantasy-vii-yoshinori-kitase-on-the-highs-and-lows-of-creating-the-timeless-playstation-classic/)).
- Hair and dress shortcuts: Cloud's slicked-back hair reduced polygons, similar for Aerith's dress ([RPGSite](https://www.rpgsite.net/news/1625-final-fantasy-vii-15th-anniversary-development-discussion-with-tetsuya-nomura-yoshinori-kitase-and-kazushige-nojima)). Constraints produced iconic silhouettes.
- Music used MIDI-like sounds, 16 of 24 channels for music, to avoid CD load times ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)).

## Primitives to steal
1. **Slot-and-level orb system.** Any ability lives in an item with its own XP; slots on gear limit and link them; mastery spawns a copy. Why: build decisions every dungeon and a sink for AP. Not when: balance cannot tolerate everyone doing everything.
2. **Damage-fed limit gauge with kill-count gate.** Hits taken charge; stronger tiers unlock by ~80 kills then 6 to 10 uses. Why: ties spectacle to engagement. Not when: players one-shot easily.
3. **Superlinear physical vs linear magical scaling.** The physical cross-term (Level x Stat)/32 vs (Level+Stat) x 6 gives late-game divergence. Why: lets two damage types have different lifecycles; simulate before shipping. Not when: you want flat scaling.
4. **Scripted enemy hook points.** Initialize, Main, Counter-by-type, Custom Events callable by other scripts. Why: bosses get phases and counters without engine changes. Not when: designers lack tooling to debug scripts.
5. **Row cover flags.** Melee reach limited by who stands in front. Why: cheap tactical geometry in a menu game. Not when: no meaningful range split.
6. **Deliberate loss beat.** Kill a loved character early enough to alter the party. Why: stakes. Not when: the player has no attachment yet; Nomura vetoed more deaths to preserve impact.

## What the designers said
- Kitase: the 3D move was to bring characters and story to life more vividly and to make the series last for decades ([PlayStation Blog](https://blog.playstation.com/2021/09/17/final-fantasy-vii-yoshinori-kitase-on-the-highs-and-lows-of-creating-the-timeless-playstation-classic/)).
- Kitase and Sakaguchi (via Wikipedia): the Aerith death should feel sudden and empty; the theme was death ([Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)).
- Kitase on materia: designed to give players substantial control over what characters can do ([PlayStation Blog](https://blog.playstation.com/2021/09/17/final-fantasy-vii-yoshinori-kitase-on-the-highs-and-lows-of-creating-the-timeless-playstation-classic/)).

## Sources
- [Wikipedia FFVII](https://en.wikipedia.org/wiki/Final_Fantasy_VII)
- [FF7 flat wiki, Damage Calculation](https://ff7-mods.github.io/ff7-flat-wiki/FF7/Battle/Damage_Calculation)
- [FF7 flat wiki, Battle Scenes](https://ff7-mods.github.io/ff7-flat-wiki/FF7/Battle/Battle_Scenes)
- [RPGSite 15th anniversary summary of Famitsu](https://www.rpgsite.net/news/1625-final-fantasy-vii-15th-anniversary-development-discussion-with-tetsuya-nomura-yoshinori-kitase-and-kazushige-nojima)
- [PlayStation Blog, Kitase](https://blog.playstation.com/2021/09/17/final-fantasy-vii-yoshinori-kitase-on-the-highs-and-lows-of-creating-the-timeless-playstation-classic/)
- [Wikibooks FFVII training](https://en.wikibooks.org/wiki/Final_Fantasy_VII/Characters/Training)
- Search-only: [Famitsu Kitase interview](https://thelifestream.net/?p=16677), [Jegged](https://jegged.com/Games/Final-Fantasy-VII/Side-Quests/Ultimate-Weapons.html)
