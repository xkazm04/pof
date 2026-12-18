# Final Fantasy VI (1994, Square)
> Deep pass 2026-12-18. Sources fetched: 6 (see Sources). Blocked or empty: Fandom (402), Siliconera and Destructoid (403), GameFAQs algorithm FAQ (403), GamesRadar (body not returned), archive.org (not fetchable here). Exact damage formulas were therefore NOT verified; they are marked (recall) or omitted.

## Core loop and session shape
- Four-character ATB battles on a field map with random encounters; menu commands (Fight, Magic, Item and per-character abilities). Each character's bar refills at a rate set by Speed ([Wikipedia FFVI](https://en.wikipedia.org/wiki/Final_Fantasy_VI)).
- The game is two halves: a linear first half that ends in an apocalypse caused by Kefka, then a freeform World of Ruin of reunions and small character-focused episodes ([Game Informer](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)).
- Production: about one year, about 30 staff, started after FFV (Dec 1992). Sakaguchi produced; Kitase handled event production and scenario, Hiroyuki Ito the battle systems ([Wikipedia FFVI](https://en.wikipedia.org/wiki/Final_Fantasy_VI)). Ito's first time directing ([Wikipedia Ito](https://en.wikipedia.org/wiki/Hiroyuki_Ito)).
- Typical session shape (recall): town or dungeon set pieces punctuated by a staged scene (opera, Figaro escape, Phantom Train); long total runtime from the sprawling second half.

## Abilities and player possibilities
- **Roster and kit:** 14 permanent playable characters, the most of any mainline entry, plus briefly controlled guests; battle party max 4 ([Wikipedia FFVI](https://en.wikipedia.org/wiki/Final_Fantasy_VI)). Each has a unique verb: Locke steals, Celes' Runic absorbs most magic until her next turn ([Wikipedia FFVI](https://en.wikipedia.org/wiki/Final_Fantasy_VI)). Sabin Blitz and Cyan Bushido are fighting-game-style command inputs ([Game Informer](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)). Gau's Rage/Leap and Sketch, Mog's dances are further bespoke verbs (recall).
- **Espers/magicite:** equipping an Esper lets the character learn its spells; frequent use makes them permanent even after removal; some give a stat bonus on level-up and each can be summoned once ([Wikipedia FFVI](https://en.wikipedia.org/wiki/Final_Fantasy_VI)). Only two characters start with magic; most others learn it via magicite ([same](https://en.wikipedia.org/wiki/Final_Fantasy_VI)).
- **Esper numbers:** one level-up bonus per Esper, some none. Examples: Bahamut HP +50%, Bismarck Strength +2, Cait Sith Mag.Pwr +1, Catoblepas HP +10%, Crusader MP +50%, Alexander and Carbuncle none. Learn rates are per-spell multipliers: Bismarck Fire/Blizzard/Thunder x20, Alexander Holy x2, Crusader Meteor x10, Bahamut Flare x2 ([Caves of Narshe espers](http://www.cavesofnarshe.com/ff6/espers.php)). The page does not define the unit of "x"; read it as relative speed (higher is faster).
- **Build space:** core stats mostly do not rise on level-up; they come from equipment, Relics and Esper bonuses (the page documents Attack/Defense/Magic Def as equipment-only) ([Caves of Narshe stats](http://www.cavesofnarshe.com/ff6/stats.php)). Relics (Hyper Wrist, Atlas Armlet, Gauntlet) alter damage rules ([Twin Critics](https://twincritics.blogspot.com/2008/09/final-fantasy-vi-transparency-of-math.html)).
- **Risk/reward:** Desperation attacks fire at low HP. Kitase designed it so beginners get a comeback while veterans who rarely hit low HP still face challenge ([Game Informer](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)).
- **Mastery ceiling:** very high because the mechanics are opaque (see Progression); exploits (Vanish, Relm Sketch) are a speedrun culture (recall).

## Progression and balancing
- Stats readable from the stat page: Evasion and Magic Evasion cap usefully at 128; Speed raises ATB rate but is a weak stat; Stamina affects Regen, Poison, Sap, Tintinnabulum healing and evasion of one-hit-KO attacks; Strength affects physical, Magic most of magical damage ([Caves of Narshe stats](http://www.cavesofnarshe.com/ff6/stats.php)).
- Hidden math: the game never explains which stat feeds which ability or how Relics compare; one critic found Gauntlet's "doubles weapon power" gain much smaller than doubling ([Twin Critics](https://twincritics.blogspot.com/2008/09/final-fantasy-vi-transparency-of-math.html)). Lesson: the build space is rich but the player cannot compute it.
- Level matters to damage but not to stats: level is in the magic and physical damage inputs while non-HP/MP stats do not rise at level-up ([search summary of FF wiki, not fetched](https://finalfantasy.fandom.com/wiki/Final_Fantasy_VI_stats)) (recall-grade).
- Damage formula shape (recall): physical ~ weapon power + level and Vigor terms, scaled by defense; magic ~ spell power x level x Magic Power; formula constants not verified.
- Difficulty (recall): mainline is easy once Espers and Relics are used; bosses with set gimmicks (Ultros, Number 024, Tunnel Armr).

## Story and quest design
- Brief: "Everyone is the main character." The whole staff brainstormed characters, Kitase screened for consistency; Sakaguchi made Terra and Locke, Kitase Celes and Gau, Nomura Shadow and Setzer, Tanaka Edgar and Sabin ([Wikipedia FFVI](https://en.wikipedia.org/wiki/Final_Fantasy_VI), [Game Informer](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)). Gau drew on Flowers for Algernon and a boy raised by wolves.
- World flip: the team tired of the hero narrowly saving the world, so they ended the world, then built an aftermath where the player picks whom to recruit. Direction-loss risk was handled by repeated test plays and in-game hints ([Game Informer](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)).
- Only the first half of the script existed at start; the second half was a blank slate ([same](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)).
- Told through play (recall): the opera is a playable rehearsal and performance; Phantom Train, Cyan's family; recruiting happens inside each character's own sub-story.

## Enemy and opponent intelligence
- Opponents run on the same ATB bar as the party, readable as speed (recall for exact values).
- Boss design is set-piece scripted: Nomura designed monsters and battle visuals; the final boss, the Statue of the Gods, was scanned from hand-drawn sketches and never repeated after 3D ([Wikipedia FFVI](https://en.wikipedia.org/wiki/Final_Fantasy_VI)).
- Counter-play examples (recall): counter-attack scripts on bosses, status-immune bosses forcing Relic planning. Not verified from fetched sources.

## Feel
- ATB: patents filed in Japan 16 July 1991 and in the US 16 March 1992 ([Wikipedia Ito](https://en.wikipedia.org/wiki/Hiroyuki_Ito)). Origin: Ito watched Formula One cars pass each other and gave characters different speed values ([same](https://en.wikipedia.org/wiki/Hiroyuki_Ito)).
- Fighting-game-style command inputs for Blitz and Bushido give hands-on variety inside a menu game ([Game Informer](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)).
- Music leitmotif per character; "Dancing Mad" about 17 minutes; ending theme over 21 minutes combining all character themes ([Wikipedia FFVI](https://en.wikipedia.org/wiki/Final_Fantasy_VI)).
- Readability gap: stat names unexplained ([Twin Critics](https://twincritics.blogspot.com/2008/09/final-fantasy-vi-transparency-of-math.html)).

## Primitives to steal
1. **Equip-to-learn loan with permanence.** Equip Esper, spells learn at a per-spell rate, then stay forever; leveled bonus per Esper. Why: any character can be rebuilt without respec fear; progress is permanent. Not when: a hard class identity is the fantasy, or when all characters converge on the same spells.
2. **Everyone-is-a-protagonist roster with a recruit hub.** 14 members, each owns a sub-story and a verb; the second half lets the player choose who to gather. Why: replay variety and emotional breadth. Not when: the budget cannot fund per-character writing; thin members become dead weight.
3. **Comeback attack at low HP.** Rare low-HP trigger that rewards survivors; designed to satisfy beginners and veterans simultaneously. Why: it flattens fail-spirals for novices without nerfing veterans who rarely reach it. Not when: one-hit kills are common, since low HP never occurs.
4. **Midpoint world reset.** After the apocalypse the map, party and goals reset into an open structure. Why: renews exploration and re-teaches the map. Not when: the opening half has not earned the fall; test for direction loss, as Kitase did, and add hints.
5. **Expose the formulas.** Counter-primitive: the game hides which stat feeds which verb ([Twin Critics](https://twincritics.blogspot.com/2008/09/final-fantasy-vi-transparency-of-math.html)); a modern build space needs tooltips that show numbers.

## What the designers said
- Kitase: the theme was "everyone is the main character," and the end-the-world choice came from weariness of narrow-escape plots ([Game Informer](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)).
- Kitase: the limit-style attack was meant to serve both beginners and veterans after complaints about FFIV's easy mode ([same](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years)).
- Ito (as summarised by Wikipedia): the ATB idea came from F1 cars passing each other at different speeds ([Wikipedia Ito](https://en.wikipedia.org/wiki/Hiroyuki_Ito)).

## Sources
- [Wikipedia, Final Fantasy VI](https://en.wikipedia.org/wiki/Final_Fantasy_VI) (read)
- [Game Informer, looking back after 25 years](https://gameinformer.com/2019/04/02/the-best-of-an-era-looking-back-on-final-fantasy-vi-after-25-years) (read)
- [Wikipedia, Hiroyuki Ito](https://en.wikipedia.org/wiki/Hiroyuki_Ito) (read)
- [Caves of Narshe, stats](http://www.cavesofnarshe.com/ff6/stats.php) (read)
- [Caves of Narshe, espers](http://www.cavesofnarshe.com/ff6/espers.php) (read, first seven espers only)
- [Twin Critics, transparency of math](https://twincritics.blogspot.com/2008/09/final-fantasy-vi-transparency-of-math.html) (read)
- Search-only (not fetched): [FF wiki FFVI stats](https://finalfantasy.fandom.com/wiki/Final_Fantasy_VI_stats)
