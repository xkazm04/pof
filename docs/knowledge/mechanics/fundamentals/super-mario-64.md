# Super Mario 64 (1996, Nintendo EAD)
> Deep pass 2026-12-18. Web search budget ran out mid-lane, so sources are direct fetches only; (recall) marks unverified memory.

## Core loop and session shape
- Hub-and-spoke: Peach's castle (three floors, moat, courtyard) with paintings as portals to 15 main courses; each course holds 7 Power Stars (6 missions plus a 100-coin star), plus 15 hidden bonus stars, 120 total ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64), [MarioWiki](https://www.mariowiki.com/Super_Mario_64)).
- Mission loop: pick a mission name in the course menu, enter the same space, find/earn the star, exit (health refills on exit with a star). Stars are mostly visible or revealed by objectives; 8 red coins spawn a star ([MarioWiki Power Star](https://www.mariowiki.com/Power_Star)).
- Gates are star-count thresholds (e.g. 30 stars for Bowser's Sub after Dark World; 50 for Tick Tock Clock and Rainbow Ride; 70 for Bowser in the Sky); endless stairs open at 70 ([MarioWiki](https://www.mariowiki.com/Super_Mario_64)). Only 70 of 120 are required, so roughly 58 percent of content is optional.
- Replaying a collected star shows it as a transparent blue star that doesn't increase the count ([MarioWiki Power Star](https://www.mariowiki.com/Power_Star)).
- Miyamoto: designed for players who explore the outside and those who rush into the castle ([Shmuplations](https://shmuplations.com/mario64/)).

## Abilities and player possibilities
- Analog 360-degree movement; walk, run, jump, crouch, crawl, climb, swim, kick, grab, punch ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64)).
- Jump tree off one button plus stick/crouch state: double jump, triple jump (needs forward momentum, bigger height with front flip), long jump (Z/L + A while running), backflip, side somersault, wall kick, ground pound (Z/L in mid-air), dive (B while running), slide kick, sweep kick, ledge climb, pole grab, throw items, swing Bowser by the tail ([MarioWiki](https://www.mariowiki.com/Super_Mario_64), [Triple Jump](https://www.mariowiki.com/Triple_Jump)).
- Koizumi: animation for button combos (e.g. jump from crouch) was added so mastery players discover more; Mario has 193 animation patterns plus about 50 rejected ([Shmuplations](https://shmuplations.com/mario64/)).
- Temporary caps unlocked by colored switches in secret courses: Wing (flight after triple jump or cannon), Metal (immune to enemies, fire, gas, unlimited air underwater), Vanish (partial intangibility). They are temporary and cannot be carried out of a course; striking the switch makes the cap available in main courses ([MarioWiki](https://www.mariowiki.com/Super_Mario_64)).
- Shell surfing: a Koopa shell becomes a vehicle and weapon.
- Mastery ceiling: the same movement toolkit powers speedruns (long jump chains, backflip skips) (recall).

## Progression and balancing
- No Small Mario state. Health is a pie of 8 wedges; internally each wedge is 256 HP and the meter runs 0 to 2,176 ([MarioWiki Health Meter](https://www.mariowiki.com/Health_Meter)).
- Healing: yellow coin 1 wedge, red coin 2, blue coin 5; Spinning Hearts 1 per spin; staying above water refills; collecting a star and exiting refills. Underwater loses 1 wedge per 8 seconds; cold water in Snowman's Land drains 3x faster and the meter can't refill there ([MarioWiki Health Meter](https://www.mariowiki.com/Health_Meter)).
- Death ejects Mario from the course (back to the castle) with a refilled meter starting at one wedge ([MarioWiki Health Meter](https://www.mariowiki.com/Health_Meter)); coins are the health economy, so exploration pays for survival.
- 1-ups: 50 yellow coins in a course grants one life at course end ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64)).
- Tuning by playtest: King Bob-omb's stage had a fast river replaced with a desert valley after it proved too punishing; the river is cut in Bob-omb Battlefield, the first map completed ([Shmuplations](https://shmuplations.com/mario64/), [MarioWiki BoB](https://www.mariowiki.com/Bob-omb_Battlefield)).
- Courses were cut from 32 in the Nov 1995 prototype to 15; the release slipped from Christmas 1995 to summer 1996 for more content ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64)).

## Story and quest design
- Story is a frame (Peach, Bowser, castle) and everything else is told by space: paintings, rooms and course names that hint at the star objective ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64)).
- Quest types inside one space: boss (Big Bob-omb on the Summit), race (Koopa the Quick), puzzle/cannon (Shoot to the Island in the Sky), collection (8 red coins), traversal (Mario Wings to the Sky), gated area (Behind Chain Chomp's Gate), plus 100 coins ([MarioWiki BoB](https://www.mariowiki.com/Bob-omb_Battlefield)).
- Friendly NPCs ask favors (Bob-omb Buddies open cannons); Toads in the castle hand out stars ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64), [MarioWiki](https://www.mariowiki.com/Super_Mario_64)).
- Bowser fights occur three times (Dark World, Fire Sea with tilting arena, Sky where he is thrown 3 times); each is the gate to the next castle tier ([MarioWiki](https://www.mariowiki.com/Super_Mario_64)).

## Enemy and opponent intelligence
- Mostly proximity/line-of-sight states with a distinct personality each ([MarioWiki](https://www.mariowiki.com/Super_Mario_64)): Goomba chases in sight; Piranha Plant sleeps if approached slowly; Boo chases when Mario's back is turned and freezes translucent when looked at; Mr. I. rotates to follow, spins out if circled; Bullet Bill swerves when close; Swoop hangs until approached; Bully only dies by being knocked into lava; Chuckya only defeated by tossing; Ukkiki runs away and must be cornered; Money Bags disguises as a coin; Klepto steals the cap.
- Design rule: each enemy forces a different counter (look, sneak, circle, throw, corner), not just stomp.
- Bosses are puzzle-fights: Whomp King (ground pound when collapsed), Big Bob-omb (grab and throw), Bowser (tail swing into bombs).
- Difficulty is mostly level geometry and hazards (iron balls rolling down the Bob-omb path) rather than adaptive AI (recall).

## Feel
- Miyamoto: getting analog stick control right was the biggest challenge; early expo feedback said "wobbly and slippery"; the team tightened the springs and used different calculations for running, jumping, etc.; physics adjusted for fun, not realism ([Shmuplations](https://shmuplations.com/mario64/)).
- Forgiving jumps: close-enough jumps succeed because players cannot judge exact distance in 3D ([Shmuplations](https://shmuplations.com/mario64/)).
- Fake blob shadow under every object regardless of lighting; Koizumi called it an iron-clad necessity: "might not be realistic, but it's much easier to play" ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64)).
- Camera: Lakitu bro films Mario; C buttons rotate/zoom, C-up for first-person, R toggles mode; the camera buzzes when it cannot rotate further ([MarioWiki Lakitu Bros.](https://www.mariowiki.com/Lakitu_Bros.)). Development began with characters and camera and months went into camera view and layout; Kawagoe programmed it ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64)). Reception was mixed: some reviewers called it near broken by later standards, others problem-free.
- Time-boxed iteration: levels were built from rough sketches and refined in-tool like clay; middle schoolers kept trying an unclimbable hill and still wanted to play again ([Shmuplations](https://shmuplations.com/mario64/)).

## Primitives to steal
- **Mission Stars in One Space** - reuse one authored area for 6-7 differently-framed objectives (boss, race, red coins, cannon, gated area, 100 coins). Why: huge content per asset, rewards re-exploration. Not when areas are thin or objectives would simply repeat.
- **Star-Count Gates** - gate progression by a currency count (30/50/70) rather than specific missions; only about 58 percent of total is required. Why: player chooses which content to skip. Not when the story needs a fixed order.
- **Health Through Collection** - coins double as healing (1/2/5 wedges) and a 8-wedge meter hides until damaged. Why: exploration is the healing economy, low UI noise. Not for games where resource scarcity must be a hard constraint.
- **Forgiving Depth Aids** - blob shadow plus generous landing tolerance. Why: 3D depth is unreadable otherwise. Not in precision-platformer designs where exact landing is the skill (see Celeste).
- **Personality Enemies** - each enemy has one clear sensing rule and one distinct counter (Boo: look at it). Why: teaches with no text. Not when counters would need tutorials per enemy type.
- **Capped Temporary Power** - power-ups that exist only in a course and vanish on exit. Why: limits balance blast radius.

## What the designers said
- Miyamoto: strict real-world physics doesn't make a good game; the team tuned feel, and the camera could be changed with a button to let players move any way they wanted ([Shmuplations](https://shmuplations.com/mario64/)).
- Koizumi: movements not tied to a gameplay goal, like the sleeping animation, were the hardest to create; he wanted more toys (balls, cars) that did not make the final game ([Shmuplations](https://shmuplations.com/mario64/)).
- Koizumi on the shadow: unrealistic but easier to play ([Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64)).

## Sources
[Wikipedia](https://en.wikipedia.org/wiki/Super_Mario_64); [MarioWiki main](https://www.mariowiki.com/Super_Mario_64); [Health Meter](https://www.mariowiki.com/Health_Meter); [Power Star](https://www.mariowiki.com/Power_Star); [Triple Jump](https://www.mariowiki.com/Triple_Jump); [Lakitu Bros.](https://www.mariowiki.com/Lakitu_Bros.); [Bob-omb Battlefield](https://www.mariowiki.com/Bob-omb_Battlefield); [Shmuplations interview](https://shmuplations.com/mario64/).
