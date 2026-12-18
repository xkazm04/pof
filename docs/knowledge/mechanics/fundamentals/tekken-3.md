# Tekken 3 (1997 arcade / 1998 PlayStation, Namco)

Depth note: the community frame-data wikis (Mizuumi, Fandom, StrategyWiki, Dustloop) were blocked, so numeric mechanics are thin; most "how it plays" is from Wikipedia and a Harada roundtable. Heavier use of (recall) than the other files. Web search quota ran out mid-lane.

## Core loop and session shape
- 3D one-on-one duel; arcade ladder per character; first to win rounds takes the match (recall for best-of-three default).
- Arcade release March 1997 on Namco System 12 with 22 fighters; PlayStation version March 1998 (JP) with 24 fighters, 10 available at start, rest unlocked by conditions ([Wikipedia: Tekken Force page](https://en.wikipedia.org/wiki/Tekken_Force), [Wikipedia: Tekken 3](https://en.wikipedia.org/wiki/Tekken_3)).
- Only 7 fighters return from Tekken 2 because the story jumps 19 years; sub-bosses from earlier games were cut to focus on core characters ([Wikipedia: Tekken 3](https://en.wikipedia.org/wiki/Tekken_3)).
- PS1 extras make a long-tail session loop: Tekken Force (side-scrolling beat-em-up) and Tekken Ball (beach-volleyball style; the ball is hit with strong attacks to damage the opponent) ([Wikipedia](https://en.wikipedia.org/wiki/Tekken_3)). Harada said Tekken Ball began as a way to teach aerial combos with a beach ball and introduced Gon ([PlayStation Blog](https://blog.playstation.com/archive/2017/06/08/extended-play-how-tekken-3-made-everybody-love-kung-fu-fighting/)).
- Sales: PS1 8.36 million (1.4 m JP, 6.96 m overseas), arcade about 35,000 units; Metacritic 96 ([Wikipedia](https://en.wikipedia.org/wiki/Tekken_3)).

## Abilities and player possibilities
- Control scheme: one button per limb (left punch, right punch, left kick, right kick), not strength tiers ([Wikipedia: Tekken series](https://en.wikipedia.org/wiki/Tekken_(series))). Four buttons plus stick directions generate hundreds of moves per character ("staggering" move counts per the PS Blog).
- Core systems: blocks, throws, throw escapes (recall: 1/2 button break), ground fighting ([Wikipedia: series](https://en.wikipedia.org/wiki/Tekken_(series))).
- Sidestep: tap up/down to move into or out of the background; adds a third axis that makes linear attacks miss ([Wikipedia: Tekken 3](https://en.wikipedia.org/wiki/Tekken_3)). The Tekken 2 entry in the fighting-game article lists sidestepping at Tekken 2; the Tekken 3 article credits Tekken 3; sources conflict, treat as "matured in 3" ([Wikipedia: Fighting game](https://en.wikipedia.org/wiki/Fighting_game)).
- Jumps are lower than before so jumping no longer dodges every ground attack; reversals available to all characters; more moves can juggle; combo throws added ([Wikipedia: Tekken 3](https://en.wikipedia.org/wiki/Tekken_3)).
- Knockdown recovery is faster and characters can roll to get up instantly but are vulnerable while rolling ([Wikipedia: series](https://en.wikipedia.org/wiki/Tekken_(series))).
- Delayed-input moves and input buffering were introduced in Tekken 3 (credited by Ushizawa, agreed by Harada) ([shmuplations roundtable](https://shmuplations.com/tekken/)).
- Mastery ceiling: execution of "electrics", i.e. frame-tight launchers and juggle routes, plus matchup knowledge of hundreds of moves (recall).

## Progression and balancing
- Harada: Tekken 3 was the first game where the team seriously considered frame data per move; a magazine's "ground combo" feature surprised him shortly after launch ([shmuplations](https://shmuplations.com/tekken/)).
- The team rebuilt the system from the ground up to fix Tekken 1/2 flaws; Harada calls it "the beginning of real Tekken" ([shmuplations](https://shmuplations.com/tekken/)).
- Point values were assigned to especially strong moves, which fed the "chicken mark" system flagging players who overused them ([shmuplations](https://shmuplations.com/tekken/)).
- Lower jumps and faster knockdown recovery were nerfs to the two dominant tactics of Tekken 2 (jump-in and okizeme) ([Wikipedia: Tekken 3](https://en.wikipedia.org/wiki/Tekken_3), my interpretation).
- Unlock progression: PS1 starts with 10 of 24 fighters; the rest unlock through ladder and mode completion ([Wikipedia](https://en.wikipedia.org/wiki/Tekken_Force)).
- Exact damage numbers, stun and juggle scaling: not fetched (recall: juggle damage decays per hit).

## Story and quest design
- Each character has an ending movie after the arcade ladder (recall); the plot is the Mishima family conflict spanning generations (19 years after Tekken 2) ([Wikipedia](https://en.wikipedia.org/wiki/Tekken_3)).
- Tekken Force doubles as a campaign: stages of side-scrolling beat-em-up with enemy types seen only there, e.g. Crow ([Wikipedia: Tekken Force](https://en.wikipedia.org/wiki/Tekken_Force)).
- Fresh cast on purpose: only 7 returning fighters, so a new player is not behind ([Wikipedia](https://en.wikipedia.org/wiki/Tekken_3)).
- Presentation as mood-setting: Hwoarang "Embu" attract sequence used optical motion capture of world Embu champion Hwang Su ([PlayStation Blog](https://blog.playstation.com/archive/2017/06/08/extended-play-how-tekken-3-made-everybody-love-kung-fu-fighting/)).
- Console port had to compress arcade data to 8-15 percent ([same](https://blog.playstation.com/archive/2017/06/08/extended-play-how-tekken-3-made-everybody-love-kung-fu-fighting/)).

## Enemy and opponent intelligence
- Arcade CPU scales across stages; sources on exact AI were not found (recall).
- Tekken Force enemies are authored waves of grunts and a stage boss, different from the duel AI ([Wikipedia: Tekken Force](https://en.wikipedia.org/wiki/Tekken_Force)).
- The "chicken mark" system penalises overuse, a social-AI in the sense that move spam is flagged ([shmuplations](https://shmuplations.com/tekken/)).
- Sidestep means a CPU or human who throws only linear attacks is punished; the opponent's pattern is read in 3D space (recall).

## Feel
- Motion-captured animation gives weight and readable limb telegraphs (ADD: PS Blog covers Embu capture) ([PlayStation Blog](https://blog.playstation.com/archive/2017/06/08/extended-play-how-tekken-3-made-everybody-love-kung-fu-fighting/)).
- Input buffer and delayed inputs make long strings forgiving ([shmuplations](https://shmuplations.com/tekken/)).
- GamePro praised "easy controls" ([Wikipedia](https://en.wikipedia.org/wiki/Tekken_3)).
- PS1 port: 2D backgrounds and lower resolution traded for stable play ([Wikipedia: Tekken Force](https://en.wikipedia.org/wiki/Tekken_Force)).

## Primitives to steal
1. **Limb-Mapped Verbs** - one button per limb gives learnable mnemonics; 4 buttons x stick directions yields hundreds of moves. Not when the verbs need pressure strengths or modifier-heavy gamepads.
2. **Sidestep Third Axis** - a cheap lateral dodge in a 2D-feeling duel invalidates linear spam without a new button. Not on a pure 2D plane.
3. **Frame Data as Design Table** - assign startup/advantage to every move and review the table (Harada's first serious pass was Tekken 3). Not when you do not need competitive parity.
4. **Overuse Flag (Chicken Mark)** - give strong moves hidden point values and flag players who spam them. Not in single-player where spam is the player's choice.
5. **Minigame Teaches Core Skill** - Tekken Ball teaches aerial hits via a beach ball; Tekken Force pads solo value. Not if the minigame needs its own tutorial.
6. **Cast Reset** - rotate the cast (7 returning of 22) so each entry has a fresh learning ground. Not for legacy-fan-driven franchises.

## What the designers said
- Harada: Tekken 3 was where the team started to seriously consider each move's frame data, and he calls it the beginning of "real" Tekken ([shmuplations](https://shmuplations.com/tekken/)).
- Harada: Tekken Ball started as a way to teach aerial combos ([PlayStation Blog](https://blog.playstation.com/archive/2017/06/08/extended-play-how-tekken-3-made-everybody-love-kung-fu-fighting/)).
- Harada later called Tekken 4 the series peak and said design went "the other way", more conservative, from Tekken 5 ([Wikipedia: series](https://en.wikipedia.org/wiki/Tekken_(series))).

## Sources
- [Wikipedia: Tekken 3](https://en.wikipedia.org/wiki/Tekken_3), [Tekken series](https://en.wikipedia.org/wiki/Tekken_(series)), [Tekken Force](https://en.wikipedia.org/wiki/Tekken_Force), [Katsuhiro Harada](https://en.wikipedia.org/wiki/Katsuhiro_Harada), [Combo (video games)](https://en.wikipedia.org/wiki/Combo_(video_games)), [Fighting game](https://en.wikipedia.org/wiki/Fighting_game)
- [Harada roundtable (shmuplations)](https://shmuplations.com/tekken/)
- [PlayStation Blog: Extended Play](https://blog.playstation.com/archive/2017/06/08/extended-play-how-tekken-3-made-everybody-love-kung-fu-fighting/)
