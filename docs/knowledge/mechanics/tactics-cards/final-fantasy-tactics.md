# Final Fantasy Tactics (1997, Square)
> Deep pass 2026-12-18. (recall) = unverified memory. Formula wikis (ffhacktics, GameFAQs, Fandom, Neoseeker, StrategyWiki) all returned 402/403, so exact formulas are NOT verified and are marked (recall). Tags: [WP] https://en.wikipedia.org/wiki/Final_Fantasy_Tactics, [SH] https://shmuplations.com/fft/, [WotL] https://en.wikipedia.org/wiki/Final_Fantasy_Tactics:_The_War_of_the_Lions, [IC] https://en.wikipedia.org/wiki/Final_Fantasy_Tactics:_The_Ivalice_Chronicles.

## Core loop and session shape
- World map travel along set paths between towns and battle points; green spots trigger random encounters; towns offer Bar (side quests), Shop, Soldier Office (recruits), and later Fur Shops for poaching ([WP]).
- Battles on isometric square-tile grids with terrain and weather; per [SH] the map is a 16x16 limit and can be rotated 360 degrees "like a diorama", hiding enemies behind buildings.
- Rewards: EXP and JP from successful actions; enemy HP is visible except for some bosses ([WP]).
- The loop is story battle, then random-encounter grinding to level jobs, then re-equip and recombine abilities (recall for the grind framing).
- Frame rate: the team held 60 fps so cursor and scroll stay responsive, accepting small maps ([SH]).
- Development: Sakaguchi conceived it in 1993 and produced; Matsuno started in late 1995 as director/scenario writer; Hiroyuki Ito designed the battle system because Matsuno lacked time and staff; the first prototype resembled real-time strategy and was scrapped ([WP]).

## Abilities and player possibilities
- Recruits start as Squire or Chemist; 20 jobs for ordinary characters (22 in War of the Lions with Onion Knight and an expanded Dark Knight) ([WP], [WotL]).
- Jobs unlock by reaching job levels (example: Job Level 2 Chemist unlocks Priest and Wizard); JP buys abilities; a fully learned job is "Mastered" ([WP]).
- Slots: each job has a fixed innate skill; characters equip a second job-skill set plus Reaction, Support and Movement slots ([WP]). This is the build space: mix a job's action set with another job's passives.
- Scale: a player can build a "super character" mastering 400+ abilities, but it is balanced so the game can be beaten well before that; about 30% more content was added for completionists ([SH]).
- Design stance: Ito disliked tedious strategy management (units, equipment, weapon switching) and wanted "a game I wouldn't feel like walking away from" ([SH]). Matsuno avoided stock terrain effects, adding them only for recognizable situations ([SH]).
- Matsuno pushed back against Ito's wish to simplify the class system ([IC]).
- Extra verbs: poaching (War of the Lions), traps in multiplayer, ([WotL]).
- Brave and Faith stats modify physical and magic output and reaction rates; thresholds (recall: Brave under 10 makes a unit flee, Faith near 0 makes magic useless and 100 makes it extreme) - NOT verified.
- Mastery ceiling: stacking passive slots from different jobs, plus exploiting height, speed and zodiac (recall).

## Progression and balancing
- Turn order: each unit acts at CT 100; each clock tick adds the unit's Speed to CT ([WP]). Speed is thus a hidden-currency stat: more actions, not more damage.
- Spells and big actions have their own charge times (recall; Game8 page 403, but prior pass cited it).
- Damage (recall, unverified): physical roughly PA x weapon power, modified by Brave, height and zodiac compatibility; magic uses MA and Faith of both caster and target. Do not use as exact numbers.
- Sales and reception: about 1.24 million in Japan by end of 1997; over 2.4 million worldwide by Aug 2011; Metacritic 83 ([WP]).
- Reviews called the difficulty curve "peculiar": some early battles very hard and some later ones "ludicrously easy" (Eurogamer's Fahey via [WotL]); criticism also of inconsistent difficulty and small battles ([WP]).
- Remaster: The Ivalice Chronicles (2025) adds an easier difficulty, autosave, field visibility options, full voice acting; no balance changes listed ([IC]).
- War of the Lions added 16:9, wireless multiplayer (team with the most remaining HP wins) and had a fan-of-original staffer rebalance the new jobs ([WotL]).

## Story and quest design
- Class inequality and the rewriting of history; Matsuno drew on game-industry hierarchy, the Dead Sea Scrolls, The Name of the Rose, and Japan's Lost Decades ([WP]).
- Two protagonists as opposite answers to the social order: Ramza (overturn it) and Delita (use it for power) ([WP]).
- Tone: Matsuno changed the music from upbeat to something suited to humans fighting humans; he wanted a serious, hard world and a small party of five main characters you grow rather than big armies ([SH]).
- Dialogue register was new for the series ("Someone like you wouldn't understand") and relationship charts showed characters who struggle to understand each other ([SH]).
- Structure: chapters with story battles; side content at the Bar and optional random encounters; the ending is ambiguous though Matsuno considered the story complete ([IC]).
- War of the Lions retranslated with archaic flavor ("magick", Dragoon, Mystic) and made the Glabados church polytheistic; added Balthier and Luso Clemens cameos ([WotL]). Producer Kawazu noted "an incredible amount of text" for an RPG ([WotL]).

## Enemy and opponent intelligence
- Enemies play by the same job/CT rules as the player (recall) and are given fixed jobs and gear per battle; story bosses often have guests and hidden HP ([WP]).
- No sources reached describing AI targeting; (recall) enemies prefer weak, low-HP or magic-vulnerable targets and cluster aggro on the nearest unit. Treat as unverified.
- Difficulty is governed by encounter level scaling with party level (recall; random encounters scale with the player's level) which produces the "peculiar" curve reviewers noted ([WotL]).
- The reviewers' noted spikes show the cost of a designer-authored story battle sequence with hand-set enemies against a build space the player can break.

## Feel
- Rotating, readable diorama maps and hand-drawn sprites rather than the VII-era polygon CG; battle graphics show growth of the characters ([SH]).
- Pace: Ito wanted swashbuckling excitement and urgency; CT order makes speed visible as a turn queue ([SH], [WP]).
- 60 fps and responsive cursor movement were prioritized over map size ([SH]).
- Slowdowns on the PSP port hurt feel (spells and attacks) ([WotL]).
- Readability: visible enemy HP and turn queue; the cost is that unit models look similar ("similar-looking characters" criticism) ([WP]).

## Primitives to steal
1. **Charge Time queue.** Rule: act at CT 100; every tick adds Speed; spells delay. Why: speed becomes a meaningful, readable stat and enables interleaved turns. Not for: games with simultaneous or real-time resolution.
2. **Job layers with passive slots.** Rule: innate skill per job + secondary job-skill set + Reaction/Support/Movement slots, bought with JP, unlocks through job levels. Why: 20+ jobs yield hundreds of builds from small data. Not for: games where every unit needs a unique identity. Needs a lot of UI explanation.
3. **Completionist surplus.** Rule: ship content (400+ abilities) beyond what is needed to win; balance for the beatable path. Why: mastery players get depth without gating casual play. Not for: tight, short games.
4. **Terrain only where recognizable.** Rule: add terrain effects only where players already expect them (Matsuno). Why: reduces rule load. Not for: puzzle tactics that need terrain as verbs.
5. **Hidden-info-by-camera.** Rule: rotatable map with enemies behind buildings. Why: cheap fog of war. Not for: fixed-camera games.
6. **Social-class story spine.** Rule: protagonists as two answers to one structural question. Why: gives every battle thematic weight. Not for: games that cannot afford heavy text.

## What the designers said
- Hiroyuki Ito wanted a game he "wouldn't feel like walking away from" and a sense of swashbuckling heroism ([SH](https://shmuplations.com/fft/), [IC](https://en.wikipedia.org/wiki/Final_Fantasy_Tactics:_The_Ivalice_Chronicles)).
- Matsuno wanted an accessible tactical RPG and said he avoided stock terrain effects, adding only recognizable ones ([SH], [WP](https://en.wikipedia.org/wiki/Final_Fantasy_Tactics)).
- Sakaguchi (via [SH]): the game is balanced so you can beat it well before mastering every job.

## Sources
- https://en.wikipedia.org/wiki/Final_Fantasy_Tactics
- https://shmuplations.com/fft/
- https://en.wikipedia.org/wiki/Final_Fantasy_Tactics:_The_War_of_the_Lions
- https://en.wikipedia.org/wiki/Final_Fantasy_Tactics:_The_Ivalice_Chronicles
- Not reachable (402/403): ffhacktics, GameFAQs, StrategyWiki, Fandom, Neoseeker, Game8; web.archive.org blocked by the tool; search budget exhausted.
