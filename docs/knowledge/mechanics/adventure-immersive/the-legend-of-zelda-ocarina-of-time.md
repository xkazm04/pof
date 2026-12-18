# The Legend of Zelda: Ocarina of Time (1998, Nintendo EAD)

Research note: Iwata Asks (developer interview) read in full across 6 pages; numbers for hearts/dungeon tables were not fetched and are (recall). Read: 7 pages.

## Core loop and session shape
- Hub (Hyrule Field) plus dungeons: gain a dungeon item, use it on the boss, return to open new areas (recall). Items double as keys.
- Time travel: pulling the Master Sword sends Link seven years forward as an adult; young and adult Link have different abilities and Link can switch after completing tasks ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)).
- Origin: development began in 1994 at Nintendo EAD for the 64DD; moved to cartridge because streaming ~500 motion-captured animations from disk was too slow; storage target grew from 16 to 32 MB ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time), [Iwata Asks 1/4](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/4)).

## Abilities and player possibilities
- Sword and shield, projectiles, bombs, magic; one context-sensitive button whose action depends on stick direction and situation (push vs climb a box) ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)).
- Ocarina: 12 melodies, all five-note, stick bends pitch; songs solve puzzles and teleport ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)). Koji Kondo called making distinct themes from five notes a "major challenge."
- Two forms: adult only has the Fairy Bow; only young Link fits small passages ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)). Adult Link was the only Link at first; a child's short sword would be disadvantaged against big enemies, and the time-travel device was added when Miyamoto and others asked for a child Link; this roughly doubled modelling/animation work ([Iwata Asks 1/3](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/3)). Young Link reused Adult Link motions via scaling but still needed ~1.5x animation ([Iwata Asks 1/4](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/4)).
- Horse: auto-jumps barriers because Miyamoto felt Zelda should not demand difficult actions; carrot system spends a carrot per whip crack for speed ([Iwata Asks 1/4](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/4)). Mounted attacks limited to arrows ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)).

## Progression and balancing
- Power from items, hearts, and a long side-quest trading sequence ending in the two-handed Biggoron Sword, the strongest sword; the Giant's Knife can break ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)).
- Item count was fixed at the start and later caused trouble because new items arrived after Aonuma had designed early dungeons and had to be re-checked ([Iwata Asks 1/5](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/5)). Lesson: lock the item list before dungeon layout, or budget re-verification.
- Items were built because "it would be nice to have something like this," then placed ([Iwata Asks 1/5](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/5)).
- Difficulty: Miyamoto wanted it more accessible than Super Mario 64; Master Quest is the redesigned harder variant ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)). Heart pieces 36 and Gold Skulltulas 100 (recall).

## Story and quest design
- Three Spiritual Stones (Deku Tree, Darunia, Ruto) to enter the Sacred Realm, then five temples to awaken Sages (Saria, Darunia, Ruto, Impa, Nabooru); Sheik is adult Zelda, seventh Sage ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)).
- All cutscenes (90+ minutes) are real-time so clothes/items show automatically; Miyamoto wanted to revise cutscenes up to completion ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time), [Iwata Asks 1/5](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/5)).
- Navi guides and gives hints; she came from replacing a generic upside-down-triangle target marker with a fairy to feel less "robotic," and her colour can signal whether a target is friend or foe ([Iwata Asks 1/3](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/3)).

## Enemy and opponent intelligence
- Z-targeting flags one opponent and tells other enemies to wait: staged one-on-one fights inside multi-enemy encounters, e.g. the two-Stalfos fight in the Forest Temple ([Iwata Asks 1/2](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/2)).
- Inspired by a staged sword show at Toei Kyoto Studio Park, plus chanbara-style combat; multi-enemy fights would be chaos if all attacked at once ([Iwata Asks 1/2](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/2)).
- Enemy and boss design by Takizawa (skull/lizard themes); characters designed for silhouette over facial detail ([Iwata Asks 2/1](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/2/1)). Bosses use the dungeon item as weakness (recall).

## Feel
- Z-target: Link faces the target, projectiles auto-aim, circle-strafe; camera auto-centres ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)). It solved Super Mario 64's problem of camera and movement axes not aligning when circling an object ([Iwata Asks 1/2](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/2)).
- First-person was prototyped and dropped: dull to look at, and Koizumi wanted Link always visible; third person made camera and battle harder but better ([Iwata Asks 1/2](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/2)).
- Known flaws: context-sensitive buttons occasionally trigger unintended actions; camera needs adjusting ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)).

## Primitives to steal
1. **Lock-on with attacker queue.** Target flag plus other enemies wait. Why: readable, fair 1-vs-N combat in 3D, solves camera and aiming together. Not for swarm games meant to induce panic.
2. **Context button.** One button, action by situation and stick direction. Why: low control count, fewer mode errors. Not where ambiguity kills (precision platforming); needs priority rules to avoid unintended actions.
3. **Item as key and as boss weakness.** Dungeon item opens the dungeon route and defeats the boss. Why: teach then test in one space. Not in open sandboxes without return paths; freeze item list first (Aonuma's lesson).
4. **Two-era hub revisit.** Same map, different era and form. Why: old space gets new reading. Not if the cost is 2x art/animation without budget (it doubled modelling work).
5. **Auto-assist for non-core skill.** Horse auto-jump removes a hard action Zelda does not want to test. Why: spends difficulty only where the design wants it. Not if the skill is the fun.
6. **Real-time cutscenes.** Render story in engine so late changes are cheap. Why: allows rewrite until ship. Not when cinematic fidelity beats iteration.

## What the designers said
- Koizumi: Z-targeting flags one particular opponent, telling the other enemies to wait ([Iwata Asks 1/2](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/2)).
- Aonuma: item count was decided at the start, which later caused trouble; the team could not see the goal because the thing was unprecedented ([Iwata Asks 1/5](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/5)).
- Miyamoto (via Osawa): a Zelda game should not require difficult actions, so the horse jumps automatically ([Iwata Asks 1/4](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/4)).

## Sources
- [Iwata Asks 1/1](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/1), [1/2](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/2), [1/3](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/3), [1/4](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/4), [1/5](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/1/5), [2/1](https://iwataasks.nintendo.com/interviews/3ds/zelda-ocarina-of-time/2/1)
- [Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Ocarina_of_Time)
