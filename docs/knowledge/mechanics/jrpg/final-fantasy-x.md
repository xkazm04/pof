# Final Fantasy X (2001, Square)
> Deep pass 2026-12-18. Sources fetched and read: 5. Sphere Grid node counts, AP tables and base-damage formulas were not fetched; those are (recall) or omitted.

## Core loop and session shape
- Linear chapters with continuous areas and no overworld map; the airship arrives late. Blitzball is required early and optional later ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)).
- Kitase on the linear choice: FFX follows its drama in a straight sequence; the sequel X-2 was built for any-order quests plus more minigames ([PlayStation Blog](https://blog.playstation.com/2022/01/05/final-fantasy-x-and-x-2-producer-reflects-on-the-innovative-ps2-titles/)).
- Production: began 1999, about 4 billion yen (roughly US$32M), 100+ staff; Kitase producer/chief director; Toriyama, Nakazato, Tsuchida split direction of events, maps, battles ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)).
- Critics praised story, visuals, battle and summons; Edge and Game Informer criticised linearity and the loss of chocobo/airship travel; Eurogamer said the Sphere Grid took up too much of the game ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)).

## Abilities and player possibilities
- **Party:** three on the field, reserves swappable at any time ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)). Swap-in on any turn makes each character a situational tool (Tidus fast, Wakka vs flying, Lulu magic, Auron armor-break, recall).
- **Aeons:** replace the party and fight until they win, fall or are dismissed; five from Cloister of Trials puzzles, three from side quests ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)). They act as a second health bar and a boss-skip resource (recall).
- **Overdrives:** many need button inputs to scale effect; trigger conditions are changeable ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)). Modes and charge rules (percent of gauge, jegged) ([Jegged](https://jegged.com/Games/Final-Fantasy-X/Overdrives/Overdrive-Modes.html)):
  - Stoic (default): damage received x 30 / max HP.
  - Warrior: damage inflicted x 10 / estimated damage x 3, cap 16.
  - Comrade: damage allies take x 20 / target max HP. Healer: healed x 16 / target max HP.
  - Flat gains: Tactician and Victim, Dancer and Sufferer and Daredevil and Loner 16% each; Avenger 30% per ally KO; Slayer 20% per kill; Hero 20% per 10,000+ HP kill; Victor 20% per battle won; Rook 10%; Coward 10% per flee; Ally 4% per turn.
  - Meaning: each mode pays for a different play style, so the gauge is a way to ask the player what they want to do.
- **Sphere Grid:** replaces XP. AP buys Sphere Levels that let you move across linked nodes; a healer can become a fighter; the International/PAL "Expert" grid starts characters at the centre with fewer nodes ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)). Kitase wanted the analogue feel of moving pieces and filling up a board ([PlayStation Blog](https://blog.playstation.com/2022/01/05/final-fantasy-x-and-x-2-producer-reflects-on-the-innovative-ps2-titles/)).
- **Mastery ceiling:** customisable weapons/armor, status-immunity stacking and overdrive modes (recall); speedrunners manipulate RNG arrays ([FFX-Info](https://grayfox96.github.io/FFX-Info/rng/damage-crit-escape-icv)).

## Progression and balancing
- **CTB turn order (exact):** each combatant has Base CTB that falls with Agility; CTB counts down per tick and the first to 0 acts; after acting CTB resets to Base CTB x Action Rank. Ties: characters before monsters, then higher Agility, then lower index ([FFX-Info CTB](https://grayfox96.github.io/FFX-Info/game-mechanics/ctb)).
- Agility to Base CTB: 1 is 28, 4 is 20, 7 to 9 is 15, 15 to 16 is 12, 29 to 34 is 8, 62 to 97 is 5, 170 to 255 is 3 ([same](https://grayfox96.github.io/FFX-Info/game-mechanics/ctb)). The curve is steep at low Agility and flat at high, so early Agility points are worth the most.
- Modifiers: Haste halves an action's CTB (rounded up), Slow doubles; Haste/Slow spells change current CTB by half or double; Weak Delay adds Base x 3/2, Strong Delay Base x 3; Sleep and Revival set CTB to Base x 3 ([same](https://grayfox96.github.io/FFX-Info/game-mechanics/ctb)).
- **Damage and odds:** variance: base damage x (240 + a 0..30 roll) / 256, so 93.75% to about 105.5%. Crit chance = user Luck minus target Luck (plus equipment bonus), hits when it exceeds a 0..100 roll, so p = crit chance / 101. Escape succeeds when a 0..255 roll is under 191, about 74.6% ([FFX-Info damage](https://grayfox96.github.io/FFX-Info/rng/damage-crit-escape-icv)).
- RNG streams are separate per actor: party members RNG20 to RNG26, Seymour and Aeons RNG27, monsters RNG28 to RNG35 ([same](https://grayfox96.github.io/FFX-Info/rng/damage-crit-escape-icv)), which makes the whole fight deterministic and tool-solvable.
- No XP means growth comes from AP and spheres; the design removes level gating within a chapter (recall).

## Story and quest design
- Nojima structured the story so the player's growing knowledge mirrors Tidus's ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)); a pilgrimage structure makes the route and its stops the plot (recall).
- First voiced Final Fantasy: Kitase felt FFVIII's emotional scenes would have landed harder with voice; cast recorded together for conversation scenes for natural performance ([PlayStation Blog](https://blog.playstation.com/2022/01/05/final-fantasy-x-and-x-2-producer-reflects-on-the-innovative-ps2-titles/)). Localization fitted English lines to the Japanese lip-sync timing, compared by Alexander O. Smith to haiku ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)).
- Choice and consequence: little by design; optional side content (Aeons, Blitzball, Celestial Weapons) carries the player's agency (recall).
- Told through play: Cloister of Trials puzzles gate Aeons and tie spiritual theme to mechanics (recall).

## Enemy and opponent intelligence
- Enemies sit on the same timeline: a monster acts when its CTB reaches 0 and rolls from its own RNG stream; ICV ranges differ by character and monster, e.g. Agility 1 gives characters 83 to 84 and monsters 84 to 93 ([FFX-Info CTB](https://grayfox96.github.io/FFX-Info/game-mechanics/ctb)). Monsters start slightly behind the party at equal Agility.
- Scripted holds: some fights keep a monster's CTB at Base x 3 until a condition releases it (Sahagin Chiefs, Anima during the Seymour fight) ([same](https://grayfox96.github.io/FFX-Info/game-mechanics/ctb)).
- Readability: a visible turn-order timeline shows how actions and status effects change the order, and the game pauses on your turn ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)). Enemy attack choices are conditional on party state (recall).
- Counters to speed: Delay Attack/Buster push enemies back on the timeline, the main answer to a fast boss ([FFX-Info CTB](https://grayfox96.github.io/FFX-Info/game-mechanics/ctb)).

## Feel
- Pause-on-turn removes time pressure; the timeline makes planning legible. Tsuchida drove ATB-to-CTB, wanting to recreate elements he enjoyed as a player ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)); Kitase says the battle designer's strategy-game background pushed turn-based for strategic depth ([PlayStation Blog](https://blog.playstation.com/2022/01/05/final-fantasy-x-and-x-2-producer-reflects-on-the-innovative-ps2-titles/)).
- Timed button inputs on Overdrives keep hands engaged ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)).
- Motion capture and skeletal animation improved faces and lip sync ([Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)).

## Primitives to steal
1. **Predicted timeline with delay verbs.** Base CTB by Agility, reset by Base x Action Rank, delays add 1.5x or 3x Base. Why: speed matters, the player can plan, and control of turn order is an ability. Not when: real-time play, or the cast is too big to read.
2. **Overdrive mode menu.** The gauge charges according to a chosen playstyle (take damage, deal damage, heal, evade, per kill, per turn at low HP). Why: it turns the super meter into a statement of identity. Not when: balancing 17 modes is unaffordable; keep 3 to 4.
3. **Swap-any-time reserve.** Three active, rest swappable with no turn cost (recall on cost) so kits are counters. Why: encourages deep roster use. Not when: swap spam trivializes boss design.
4. **Visible build board.** The Sphere Grid shows future power as a path; Expert grid shrinks it. Why: players pre-plan and feel progress. Not when: the grid becomes the game (Eurogamer's critique); keep it under a fraction of play time.
5. **Deterministic per-actor RNG.** Separate streams per actor and fixed formulas let tools simulate fights. Why: testable balance; speedrun scene. Not when: you want true surprise.
6. **Fixed-roll variance band.** 240..270 over 256, plus crit as luck difference over 101. Why: small, predictable swings. Not when: higher variance is the fantasy.

## What the designers said
- Kitase: the Sphere Grid came from board-game feel, "moving pieces and filling up the board" ([PlayStation Blog](https://blog.playstation.com/2022/01/05/final-fantasy-x-and-x-2-producer-reflects-on-the-innovative-ps2-titles/)).
- Kitase: turn-based combat was adopted for strategic depth because the battle designer came from strategy games ([same](https://blog.playstation.com/2022/01/05/final-fantasy-x-and-x-2-producer-reflects-on-the-innovative-ps2-titles/)).
- Kitase: voice acting was added because FFVIII's emotional scenes would have had more weight with it ([same](https://blog.playstation.com/2022/01/05/final-fantasy-x-and-x-2-producer-reflects-on-the-innovative-ps2-titles/)).

## Sources
- [Wikipedia FFX](https://en.wikipedia.org/wiki/Final_Fantasy_X)
- [FFX-Info, CTB](https://grayfox96.github.io/FFX-Info/game-mechanics/ctb)
- [FFX-Info, damage/crit/escape/ICV](https://grayfox96.github.io/FFX-Info/rng/damage-crit-escape-icv)
- [Jegged, Overdrive modes](https://jegged.com/Games/Final-Fantasy-X/Overdrives/Overdrive-Modes.html)
- [PlayStation Blog, Kitase on X and X-2](https://blog.playstation.com/2022/01/05/final-fantasy-x-and-x-2-producer-reflects-on-the-innovative-ps2-titles/)
