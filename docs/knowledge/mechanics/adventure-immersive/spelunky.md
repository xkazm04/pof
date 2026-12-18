# Spelunky (2008 freeware / 2012 XBLA / 2013 HD, Derek Yu; Spelunky 2 2020)

Source note: spelunky.wiki enemy pages and Derek Yu's essays 404 or were disambiguation stubs, so exact enemy numbers are (recall).

## Core loop and session shape
- A run is a single life through 4 areas of rising difficulty; death returns to the start; no save points ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)). Levels are random every run.
- Yu took from roguelikes random generation, no saves, frequent death and discovery, but rejected turn-based dungeon crawling and merged them with platformer feel ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)).
- Release path: freeware 21 Dec 2008 on TIGSource, source released 25 Dec 2009, XBLA remake 2012 with Andy Hull as programmer after Jonathan Blow pushed for a console release ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)).
- Session shape: a run is about 20-40 minutes for a good player (recall); each level 1-3 minutes.

## Abilities and player possibilities
- Verbs: whip, jump on enemies, throw items, limited bombs and ropes; rescued damsels restore health; one button interacts with any object (NetHack depth without long command lists) ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)).
- Destructible terrain (NetHack pickaxe inspiration) lets players carve their own routes, which the article says makes progression more lenient ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)).
- Starting kit is stock bombs, ropes and hitpoints ([spelunky.wiki](https://spelunky.wiki/wiki/Spelunky_HD)); numbers 4 HP / 4 bombs / 4 ropes (recall).
- Risk/reward: shops sell items and shopkeepers become lethal if robbed; damsel rescue restores health; items (jetpack, cape, shotgun) are found per run and synergise (recall).
- Mastery ceiling: skilled players speedrun by bombing straight down and chaining item combos; no persistent power-ups, so skill alone improves (recall).

## Progression and balancing
- No meta progression: unlock shortcuts only (Spelunky 2 adds unlockable tunnels as shortcuts after death and 19 unlockable characters) ([Wikipedia Spelunky 2](https://en.wikipedia.org/wiki/Spelunky_2)).
- Difficulty is held high on purpose. Edmund McMillen asked to reduce the starting-area arrow trap damage; Yu refused: early difficulty teaches players that failure is expected ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)).
- Level structure: 16 rooms in a 4x4 grid, solution path from top row random-walking with roll 1-5 (1-2 left, 3-4 right, 5 down), edge forces a drop and reverses direction, a drop sets the room to type 2 (bottom exit), exit reached by dropping off the bottom row ([Tiny Subversions part 1](https://tinysubversions.com/spelunkyGen/)).
- Room types: 0 side room (no guaranteed exits), 1 left+right, 2 left+right+bottom, 3 left+right+top; non-path cells become type 0, snake pits are 3-4 stacked type-0 rooms ([part 1](https://tinysubversions.com/spelunkyGen/)).
- Each room type has 8-16 templates, each a 10x8 tile grid; probabilistic tile codes (25% pushblock, 33% spike, 50/50 block-or-empty); obstacle blocks 5x3 inside templates; rooms randomly mirrored ([part 2](https://tinysubversions.com/spelunkyGen2/)).
- Metacritic about 87 (HD) ([spelunky.wiki](https://spelunky.wiki/wiki/Spelunky_HD)).

## Story and quest design
- Original: almost no story; Spelunky 2 adds a family/kinship story, delivered through in-world journal entries and Base Camp interactions; Yu wanted a "living, breathing place" ([Wikipedia Spelunky 2](https://en.wikipedia.org/wiki/Spelunky_2)).
- Meta-structure: secret areas, hidden unlocks and the Black Market/City of Gold are optional discovery goals (recall).
- Narrative is the run itself: emergent anecdotes from systems colliding (a bomb, a shopkeeper, an arrow trap).

## Enemy and opponent intelligence
- Yu compared enemy design to Pac-Man's ghosts: different but unified behaviours ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)).
- Typical simple behaviours: snakes patrol, spiders drop on proximity, bats wake when near, arrow traps fire along a line (recall).
- Time pressure director: a ghost appears after a time limit per level (about 2:30 in HD, recall) and chases through walls; this punishes stalling.
- Procedural layout also drives enemy ecology: enemies and traps placed after the room skeleton (not covered in part 2 text) ([part 2](https://tinysubversions.com/spelunkyGen2/)).

## Feel
- Yu cited Super Mario as a biggest inspiration, particularly for "feel and physics" ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)).
- Readability: tile-based 10x8 rooms mean hazards are visible within one screen (recall about screen = one room).
- Deaths feel fair because systems are deterministic given a layout; chaos comes from interactions (recall).

## Primitives to steal
1. **Four-by-four path-first level generator.** Rule: random walk with 1-5 roll builds a guaranteed solvable path, fill the rest with side rooms from templates (8-16 per type), then mirror ([part 1](https://tinysubversions.com/spelunkyGen/), [part 2](https://tinysubversions.com/spelunkyGen2/)). Why: solvability by construction, local hand-authored feel. Not when: you need large open spaces or narrative-critical geometry.
2. **Probabilistic tiles inside authored templates** (25% / 33% / 50%). Why: authored hazards with variety. Not when: exact puzzle layouts matter.
3. **Teach by early failure.** Keep starting-area damage high; failure is the tutorial (Yu's refusal) ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)). Not when: casual audience on first session.
4. **Simple unified enemy rules that collide** (Pac-Man ghost principle). Why: depth from interaction, not from per-enemy complexity. Not when: you need scripted boss drama.
5. **Destructible terrain as the skill expression and leniency valve.** Not when: levels must remain authored.
6. **One-button interact** for deep object interactivity ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)).

## What the designers said
- Yu on early difficulty: failure is expected, so the arrow trap damage stays ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky), secondhand).
- Yu on sequels: they are "extensions of the previous games", and he wanted the world to feel living ([Wikipedia Spelunky 2](https://en.wikipedia.org/wiki/Spelunky_2)).
- Yu on genre merging: took roguelike consequences of permadeath but found turn-based crawling uninteresting ([Wikipedia](https://en.wikipedia.org/wiki/Spelunky)). No first-hand talk could be fetched.

## Sources
- https://en.wikipedia.org/wiki/Spelunky
- https://en.wikipedia.org/wiki/Spelunky_2
- https://tinysubversions.com/spelunkyGen/
- https://tinysubversions.com/spelunkyGen2/
- https://spelunky.wiki/wiki/Spelunky_HD
- Unreadable: spelunky.wiki ghost/shopkeeper pages (404/disambiguation), derekyu.com, Game Developer pages (listings only)
