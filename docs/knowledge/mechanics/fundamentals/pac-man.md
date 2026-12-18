# Pac-Man (1980, Namco)

Primary source: Jamey Pittman's [The Pac-Man Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier) (reverse-engineered rules from the ROM; exact numbers below are from it unless marked).

## Core loop and session shape
- Eat all 244 dots (240 small, 4 energizers) in a 28 x 36 tile grid (8-pixel tiles) while four ghosts hunt; clearing the dots ends the level ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Energizers reverse the ghosts and make them frightened, so the hunter becomes prey for a short, shrinking window ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Fruit appears twice per round, after 70 and 170 dots eaten, stays 9 to 10 seconds, worth 100 to 5,000 depending on level ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Session shape: endless levels, escalating speed; level 256 is a kill screen caused by an overflow in the bonus-symbol routine; perfect score 3,333,360 ([Wikipedia](https://en.wikipedia.org/wiki/Pac-Man), [Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Design brief: Iwatani wanted a nonviolent, approachable game for women and couples; eating was the theme; a maze was added because scattered food gave no structure ([Wikipedia](https://en.wikipedia.org/wiki/Pac-Man), [Wikipedia: Iwatani](https://en.wikipedia.org/wiki/Toru_Iwatani)). 9-person team, about 17 months ([Wikipedia](https://en.wikipedia.org/wiki/Pac-Man)).

## Abilities and player possibilities
- One verb set: steer in 4 directions. Depth comes from timing and routing, not buttons.
- Cornering: Pac-Man may start turning before the tile centre (3 pre-turn pixels entering a four-way from the left, 4 from the right) and then moves diagonally at effectively double speed until aligned ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). Head-faking the ghosts uses direction changes, since ghosts do not read joystick input ([Dossier FAQ](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Resource/risk: eating a dot costs 1 frame (1/60 s) and an energizer 3 frames, so eating is a speed tax; running on cleared corridors is faster ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Mastery ceiling: pattern play. Frightened-ghost randomness uses a PRNG reset each level and life, so memorized routes repeat; only fruit duration (9 to 10 s) varies, so one hesitation ruins a pattern ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).

## Progression and balancing
- Speeds as percent of max (Pac-Man / Pac-Man eating dots / ghost normal / ghost frightened / ghost in tunnel): level 1: 80 / 71 / 75 / 50 / 40; levels 2-4: 90 / 79 / 85 / 55 / 45; levels 5-20: 100 / 87 / 95 / 60 / 50; level 21+: 90 / 79 / 95 / - / 50 ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). Note ghosts on level 5+ move at 95 percent while Pac-Man is 100 and loses 13 percent eating.
- Scatter/chase timers (seconds) level 1: scatter 7, chase 20, scatter 7, chase 20, scatter 5, chase 20, scatter 5, then chase forever; levels 5+ shorten early scatters to 5 ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). The timer pauses during frightened mode.
- Frightened duration shrinks per level to one or two seconds early; by level 19 ghosts stop turning blue but still reverse ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). Per-level table A.1 was not in the fetched text.
- Scoring: dot 10, energizer 50, ghost combo 200/400/800/1,600 per energizer (12,000 bonus for all four on all early-level eats), level clear 2,600 from dots ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). Doubling combo makes timed energizer use the score engine.
- Cruise Elroy: Blinky speeds up at 20 dots left, again at 10 (level 1), and chases Pac-Man instead of his corner during scatter ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). Rubber-band in reverse: the closer you are to finishing, the more pressure.

## Story and quest design
- No story in the maze; intermissions are short cartoon gags between levels (recall). Ghosts were chosen as villains because they are common cartoon antagonists ([Wikipedia](https://en.wikipedia.org/wiki/Pac-Man)). Power pellets were borrowed from Popeye's spinach ([same](https://en.wikipedia.org/wiki/Pac-Man)).

## Enemy and opponent intelligence
- Rule of movement: ghosts cannot reverse on their own; at each intersection they pick the exit whose tile is closest (straight-line) to their target; ties break up, left, down, right ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). Mode changes force a reversal (except frightened to chase/scatter), which doubles as a telegraph ([Game Developer excerpt](https://www.gamedeveloper.com/game-platforms/feature-the-i-pac-man-i-dossier)).
- Targets in chase: Blinky = Pac-Man's tile. Pinky = 4 tiles ahead of Pac-Man's heading (with a famous up-direction overflow bug adding 4 left). Inky = double the vector from Blinky to the tile 2 ahead of Pac-Man (same up bug). Clyde = Pac-Man's tile if more than 8 tiles away, else his own corner ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Scatter: each ghost targets an off-maze corner tile and circles it ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). Upward turns are forbidden at two zones near the ghost house; side tunnels halve ghost speed ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- House release: Pinky out immediately; Inky leaves after 30 dots (level 1) and 0 from level 2; Clyde after 60 (level 1), 50 (level 2), 0 from level 3; after a death a global counter releases at 7/17/32; an inactivity timer (4 s, 3 s from level 5) forces the next ghost out ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)). That is an anti-stalling rule.
- Names tell the personality: oikake (chase), machibuse (ambush), kimagure (fickle), otoboke (play dumb) ([Wikipedia](https://en.wikipedia.org/wiki/Pac-Man)). Kotaku, citing PBS, says the ebb and flow was deliberate ([Kotaku](https://kotaku.com/pac-man-ghosts-are-smarter-than-you-think-1683857357)).

## Feel
- Deterministic and legible: four colours (Namco's president wanted all red; Iwatani argued for different colours) so each hunter reads at a glance ([Wikipedia](https://en.wikipedia.org/wiki/Pac-Man)). Cornering forgiveness makes turns feel responsive; the 1-3 frame eating stall makes dot eating feel like a cost ([Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Death is quick and the fault is always visible (no randomness in the hunters).

## Primitives to steal
1. **Targeting personality:** same movement rule (nearest tile to a target), four different target formulas (self, ahead, vector through a partner, self-until-near). Why: four rules produce flanking and a team feel with almost no code. Not when enemies need authored scripted behaviours or ranged attacks.
2. **Scatter/chase wave cycle:** 7/20/7/20/5/20/5/forever, with forced reversal at the switch. Why: guaranteed breathing room that the player can learn to read; the finite schedule then goes to permanent chase. Not for games where fairness needs adaptive pacing.
3. **Frightened role-flip with doubling reward:** energizer reverses the chase; kills pay 200/400/800/1,600; duration shrinks with level. Why: a risk-reward spike the player controls. Not when reversing roles has no readable cue.
4. **Closeness-based speed-up (Elroy):** an enemy accelerates as player progress nears completion. Why: end-of-level pressure. Not for games with no obvious progress bar.
5. **Anti-stall release timer:** if the player stops scoring, the next enemy leaves its pen after 3 to 4 s. Why: punishes camping without a message. Not for puzzle or stealth games where waiting is the verb.
6. **Pattern-friendly determinism:** seeded randomness that resets per life. Why: speedrun and mastery loop. Not for roguelike variety.

## What the designers said
- Iwatani wanted to create images that communicate with people and a game that is approachable, noting maze structure gave purpose to the eating ([Dossier, quoting Iwatani](https://www.gamedeveloper.com/design/the-pac-man-dossier)).
- Iwatani decided in late 1979 to make a video game that appealed to women, cute and food-themed ([Wikipedia: Iwatani](https://en.wikipedia.org/wiki/Toru_Iwatani)).
- Direct ghost-AI interview quotes were not reached; the Kotaku piece relays the intent second hand.

## Sources
- [The Pac-Man Dossier](https://www.gamedeveloper.com/design/the-pac-man-dossier)
- [Game Developer feature excerpt](https://www.gamedeveloper.com/game-platforms/feature-the-i-pac-man-i-dossier)
- [Wikipedia: Pac-Man](https://en.wikipedia.org/wiki/Pac-Man)
- [Wikipedia: Toru Iwatani](https://en.wikipedia.org/wiki/Toru_Iwatani)
- [Kotaku: Pac-Man ghosts are smarter than you think](https://kotaku.com/pac-man-ghosts-are-smarter-than-you-think-1683857357)
