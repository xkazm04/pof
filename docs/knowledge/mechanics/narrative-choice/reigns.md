# Reigns (2016, Nerial / Devolver Digital)
> Researched 2026-12-18. Primary design source is Alliot's Game Developer deep dive. (recall) marks unverified memory. Fewer primary sources than the other four games; no GDC talk was reachable.

## Core loop and session shape
- You are a king. Advisers show a card with a binary choice; swipe left or right. Four meters (church, people, army, money): if any fills or empties the reign ends and a new monarch starts ([Wikipedia](https://en.wikipedia.org/wiki/Reigns_(video_game)), [Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-creating-an-adaptive-narrative-in-i-reigns-i-)).
- A reign is short (a handful of minutes, (recall)); the long loop is many reigns, unlocking cards and carry-over effects (e.g. a crusade) and breaking the Devil's curse. The Devil visits in 666, 1332, 1998; failing before his visits end resets the game ([Wikipedia](https://en.wikipedia.org/wiki/Reigns_(video_game))).
- It began as a lean management sim; the first bundle had about 50 cards ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-creating-an-adaptive-narrative-in-i-reigns-i-)).

## Abilities and player possibilities
- One verb: swipe. Depth is in what you can read before swiping: cards show which meters an option affects but not by how much or the sign (stated for Game of Thrones; same grammar) ([Wikipedia: GoT](https://en.wikipedia.org/wiki/Reigns:_Game_of_Thrones)).
- Resources: four meters, each with two fail states (too low or too high); no inventory in the original. Her Majesty adds items that bypass offered choices and make new options; you play a queen and continue as the heir ([Wikipedia: Her Majesty](https://en.wikipedia.org/wiki/Reigns:_Her_Majesty)).
- Mastery: learn which cards are "bait" (you will be punished for the greedy option) and steer meters toward the middle while pursuing unlock goals. Information, not reflexes, is the skill; Pocket Gamer praised "information as the main driver of progression" ([Wikipedia: GoT](https://en.wikipedia.org/wiki/Reigns:_Game_of_Thrones)).
- Game of Thrones adds per-character challenges and minigames (jousting, tavern brawl) ([Wikipedia: GoT](https://en.wikipedia.org/wiki/Reigns:_Game_of_Thrones)).

## Progression and balancing
- Pillar balance: any choice helps one pillar and hurts another; the extremes at both ends keep the player from maxing one ([Wikipedia](https://en.wikipedia.org/wiki/Reigns_(video_game))).
- Unlock progression by completing tasks; later cards and sub-plots only enter the bag after prerequisites ([Wikipedia](https://en.wikipedia.org/wiki/Reigns_(video_game))).
- Content volume: ~50 cards at prototype; Her Majesty reports 1,200 to 1,300 cards, up from 800 in the first game (citation-needed on Wikipedia, treat as approximate) ([Wikipedia: Her Majesty](https://en.wikipedia.org/wiki/Reigns:_Her_Majesty)).
- Exact meter ranges, per-choice deltas, card sizes: not published in sources read. Any numbers I would give are (recall) and omitted.

## Story and quest design
- Authored in layers: one-shot cards, mini-storylines over several reigns, add-on characters that permanently add cards, the devil storyline, and a meta-game across centuries ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-creating-an-adaptive-narrative-in-i-reigns-i-)).
- The global state is called "qualities"; the bag is recompiled against them every swipe (same article).
- The Devil subplot was added late to explain why characters repeat dialogue and why you keep reigning ([Wikipedia: Three Kingdoms](https://en.wikipedia.org/wiki/Reigns:_Three_Kingdoms)).
- Alliot used the Oulipo idea of constrained writing: "short direct question, quick snappy answer, dire consequences" ([Wikipedia: Beyond](https://en.wikipedia.org/wiki/Reigns:_Beyond)).
- Alliot described the system as "a tool or a grammar" for unexpected situations, not a closed system needing fixed content (Game Developer above).

## Enemy and opponent intelligence
- The opponent is the card director (a weighted bag). Each swipe: start with all cards, remove those that do not fit the state (Queen cards when unmarried, church-gated cards when the church is weak, recently played ones), give each remaining card a size, draw one at random ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-creating-an-adaptive-narrative-in-i-reigns-i-)).
- A war adds about 10 large cards so they dominate while it lasts; when it ends they leave and jester cards become likelier. Some events lock you into a tiny bag (dungeon, duels, a single-card devil path) (same article).
- No difficulty scaling AI beyond state gating.

## Feel
- Swipe replaced portraits with cards because everyone already knows moving cards, removing the need for a tutorial ([Wikipedia: Three Kingdoms](https://en.wikipedia.org/wiki/Reigns:_Three_Kingdoms)).
- Tinder inspired the gesture; Alliot says the weight comes from consequences, not the swipe (Game Developer).
- Short cards, chiptune by Disasterpeace, flat art; The Guardian (3/5) said binary choices limited depth and some cards were confusing; several reviewers found it repetitive ([Wikipedia](https://en.wikipedia.org/wiki/Reigns_(video_game))).

## Primitives to steal
- **Weighted-bag director** - recompute eligible cards each beat, weight by size, draw one; events add big cards that dominate then expire. Why: authored feel with emergent order, no scripting graph. Not for: tightly ordered story beats.
- **Two-sided fail meters** - 3 to 5 meters with a loss at both extremes. Why: no dominant strategy. Not for: more than about five meters.
- **Death as a chapter** - failing starts a new run in the same persistent story (heir, new king). Why: failure becomes narrative progress. Not for: games wanting a single arc.
- **Tiny-bag sub-system** - lock the director to a handful of cards for a scene (duel, dungeon). Why: scripted scenes inside a random director.
- **Late-added meta-reason** - a framing plot (the Devil) explains the loop. Why: justifies repetition. Not for: when the loop is already diegetic.

## What the designers said
- Alliot: the system is "a tool or a grammar" for unexpected situations ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-creating-an-adaptive-narrative-in-i-reigns-i-)).
- He wanted to "mock the way our societies tend to deal with complexity" ([Wikipedia](https://en.wikipedia.org/wiki/Reigns_(video_game))).
- Quote on structure: "Who is to say that the discovery of the blue mushroom is not a consequence of recruiting the witch?" (paraphrased from the Game Developer article).

## Sources
- https://gamedeveloper.com/design/game-design-deep-dive-creating-an-adaptive-narrative-in-i-reigns-i-
- https://en.wikipedia.org/wiki/Reigns_(video_game)
- https://en.wikipedia.org/wiki/Reigns:_Her_Majesty
- https://en.wikipedia.org/wiki/Reigns:_Game_of_Thrones
- https://en.wikipedia.org/wiki/Reigns:_Three_Kingdoms
- https://en.wikipedia.org/wiki/Reigns:_Beyond
