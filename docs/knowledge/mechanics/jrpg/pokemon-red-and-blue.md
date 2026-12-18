# Pokemon Red and Blue (1996, Game Freak)

Research note: the web-search budget ran out mid-lane, so this file leans on primary sources (the pret `pokered` disassembly, Smogon, Dragonflycave) and Wikipedia. Interview depth is thin. `(recall)` = unverified memory.

## Core loop and session shape
- Walk the overworld, meet wild or trainer battles, weaken then catch, train, beat 8 Gym Badges, then the Elite Four and rival; complete a 151-species Pokedex ([Wikipedia](https://en.wikipedia.org/wiki/Pok%C3%A9mon_Red_and_Blue)).
- Three core screens: overworld, side-view battle, menu. Fleeing is impossible in trainer battles; fainted Pokemon need an item or a Pokemon Center (same page).
- The social loop is the second loop: some Pokemon evolve only by trade and each version has exclusives, so the Pokedex cannot be finished alone (same page).
- Miyamoto: Red and Green had slightly different encounter chances to push friends to trade; slogan "The game begins when you select your cart" ([Shmuplations](https://shmuplations.com/pokemon/)).

## Abilities and player possibilities
- Verbs per turn: one of up to 4 moves, an item, a switch, or flee (wild only) ([Wikipedia](https://en.wikipedia.org/wiki/Pok%C3%A9mon_Red_and_Blue)). Party of up to 6 ([Gameplay of Pokemon](https://en.wikipedia.org/wiki/Gameplay_of_Pok%C3%A9mon)).
- Build space = which 6 of 151 and which 4 moves. Type chart is the synergy layer: the data table has 38 super-effective, 38 not-very-effective and 6 no-effect rows ([pokered type_matchups.asm](https://raw.githubusercontent.com/pret/pokered/master/data/types/type_matchups.asm); counts from the fetch summary, not hand-verified).
- Physical vs special is decided by move type in Gen I (Normal, Fighting, Rock, Ground, Ghost, Flying, Poison, Bug physical; the rest special) ([Smogon RBY mechanics](https://www.smogon.com/rb/articles/rby_mechanics_guide)).
- Status as a resource: sleep lasts a random 1 to 7 turns, paralysis quarters Speed, burn halves Attack, confusion lasts 2 to 5 turns ([pokered effects.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/effects.asm)).
- Mastery ceiling: crit chance scales with base Speed, so fast species crit often (Electrode about 27.3%, Snorlax about 5.85%); high-crit moves use x8 the base threshold ([Smogon](https://www.smogon.com/rb/articles/rby_mechanics_guide), [core.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/core.asm)).
- Catching is the risk/reward verb: lower HP and status raise odds; Master Ball always works ([Dragonflycave](https://www.dragonflycave.com/mechanics/gen-i-capturing/)).

## Progression and balancing
- Gym badges gate the League and give +12.5% (x + x/8) to one stat each: Boulder Attack, Thunder Defense, Soul Speed, Volcano Special; not applied in link battles ([core.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/core.asm)).
- Damage core: ((2 x level / 5 + 2) x power x Attack / Defense) / 50, capped at 997 before modifiers; Reflect doubles Defense, Light Screen doubles Special; on a crit the level is doubled and stat stages are ignored ([core.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/core.asm)). Random factor is a byte of 217 to 255 over 255, so about 85 to 100% (same file).
- Accuracy is a byte compare, so "100%" moves miss 1/256 of the time; 90% is 229/256, 75% is 191/256 ([Smogon](https://www.smogon.com/rb/articles/rby_mechanics_guide)).
- Stat stages cap at +6/-6; stats cap at 999 ([effects.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/effects.asm)).
- Catch algorithm: random R1 (0-255 Poke Ball, 0-200 Great, 0-150 Ultra/Safari) minus status S (25 asleep/frozen, 12 poison/burn/paralysis); R* < 0 caught; else needs base catch rate C >= R* and a second roll R2 <= F where F = min(255, floor(floor(maxHP x 255 / G) / max(1, floor(HP/4)))), G = 8 for Great Ball and 12 otherwise. Catch rate runs from 3 (legendaries) to 255 (Caterpie, Pidgey) ([Dragonflycave](https://www.dragonflycave.com/mechanics/gen-i-capturing/)).
- Known flaws that shaped the meta: Focus Energy quarters crit instead of raising it; Poison hits Bug and Bug hits Poison; Ghost does nothing to Psychic ([Smogon](https://www.smogon.com/rb/articles/rby_mechanics_guide), [core.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/core.asm)). Unplanned asymmetry became a metagame.

## Story and quest design
- A thin spine: eight gyms in order, a rival who always picks the type that beats yours, a villain team in between ([Wikipedia](https://en.wikipedia.org/wiki/Pok%C3%A9mon_Red_and_Blue)). The rival starter rule is a built-in teaching counter.
- Story is told through collecting and trading, not cutscenes. The protagonist is "basically, he's me as a kid" (Tajiri, same page).
- Pokemon faint rather than die because Tajiri did not want to add pointless violence (same page).
- Over 300 creatures were designed but 151 used; mixed designer specialties gave "a natural balance" ([Shmuplations](https://shmuplations.com/pokemon/)).

## Enemy and opponent intelligence
- Wild Pokemon pick each of their 4 move slots at 25% each, re-rolling disabled or empty slots ([core.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/core.asm)).
- Trainer move choice: each move starts at score 10, lowest wins ties at random; Layer 1 adds +5 to pure status moves (sleep, poison, paralysis) when the player is already statused; Layer 2 gives -1 to certain stat-raising moves, only while an encouragement counter equals 1 (it is incremented as the enemy executes moves; exact reset not verified); Layer 3 gives -1 to super-effective moves and +1 to bad-matchup moves if a better move exists ([pokered trainer_ai.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/trainer_ai.asm)).
- Layers by class: Youngster and Cue Ball none; most grunts layer 1; Misty, Surge, Erika, Koga, Blaine, Sabrina, Giovanni, Lance and rival 2/3 use layers 1+3; Pokemaniac and Lorelei use all three ([move_choices.asm](https://raw.githubusercontent.com/pret/pokered/master/data/trainers/move_choices.asm)). Difficulty is a ladder of how many heuristics a class runs.
- Item AI: each class gets a use count and a probability gate, e.g. Erika 50% chance when HP < 1/10 to use a Super Potion (heals 50); Lance 50% when HP < 1/5 for a Hyper Potion (200); Brock Full Heal on status, up to 5 uses; Juggler and Agatha switch ([trainer_ai.asm](https://raw.githubusercontent.com/pret/pokered/master/engine/battle/trainer_ai.asm), [ai_pointers.asm](https://raw.githubusercontent.com/pret/pokered/master/data/trainers/ai_pointers.asm)). AI switches only with 2+ healthy mons (same file).
- Most low trainers use GenericAI that does nothing (ai_pointers.asm).

## Feel
- Enemy front sprite, ally back sprite: Sugimori says showing both fronts "would mess everything up"; the back sprite doubled art cost but made players protective of the creature ([Shmuplations](https://shmuplations.com/pokemon/)).
- Turn-based with no timing input; feel comes from sound (four-channel Game Boy audio, cries in the same channels per [Wikipedia](https://en.wikipedia.org/wiki/Pok%C3%A9mon_Red_and_Blue)) and immediate HP-bar response (recall).

## Primitives to steal
1. **HP-and-status capture odds.** Roll R1 minus status bonus (12 or 25), then compare to a per-species rate and an HP factor. Why: makes "weaken first, then act" the optimal play and gives rare targets low rates (3 to 255). Not when: capture is not the loop's core verb.
2. **Layered AI heuristics per trainer class.** 3 additive move-score layers (avoid redundant status, prefer buffs once, prefer super-effective) assigned per class, plus item AI with a per-battle use count and a probability gate. Why: tiered difficulty for almost no code; boss classes feel smarter. Not when: players can read the system and farm it (Gen I AI is easily exploited).
3. **Rival counter-pick.** Rival always picks the type that beats yours. Why: a free, personal teaching moment on counters. Not when: the player can reach the rival before choosing.
4. **Version split to force social exchange.** Different encounter tables per cart plus trade-only evolutions. Why: turns a single-player collect list into a social need. Not when: no online or trade channel exists.
5. **Stat-byte percent thresholds.** Accuracy 255/256, damage roll 217..255, crit from Speed. Why: cheap tuning knobs with legible percentages. Not when: the quirks (1/256 miss, Focus Energy bug) would read as bugs.

## What the designers said
- Tajiri: the trading idea came from imagining data moving across two Game Boys joined by a cable ([Wikipedia](https://en.wikipedia.org/wiki/Pok%C3%A9mon_Red_and_Blue)).
- Sugimori: the team designed over 300 creatures and used only 151; the back-sprite choice made the player feel protective ([Shmuplations](https://shmuplations.com/pokemon/)).
- Miyamoto: split versions so friends have to trade; praised Tajiri for balancing good gameplay with broad appeal (same page).

## Sources
Wikipedia Red/Blue; Wikipedia Gameplay of Pokemon; Smogon RBY mechanics; Dragonflycave Gen I capture; Shmuplations Pokemon; pokered trainer_ai.asm, ai_pointers.asm, move_choices.asm, core.asm (parts), type_matchups.asm, effects.asm (links inline). 11 pages read. Not read: Bulbapedia (403), pokemondb (404).
