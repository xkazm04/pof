# Celeste (2018, Maddy Makes Games)
> Deep pass 2026-12-18. Physics numbers come from the published source code. "Derived" marks my own arithmetic from those constants; (recall) marks unverified memory. Several interviews (GameSpot, RPS, USgamer, Eurogamer, Nintendo Life, GQ-style) were blocked or errored.

## Core loop and session shape
- Single-screen challenges chained into 8 chapters (+ free Farewell ninth chapter, Sept 2019), checkpoints between screens, death is instant and respawn takes about 0.6 s ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game)), [Player.cs](https://raw.githubusercontent.com/NoelFB/Celeste/master/Source/Player/Player.cs): IntroRespawnBegin runs a 0.6 s tween).
- Loop: read screen, plan route, execute, die, retry within a second or two, move to next screen. Failure is the teaching tool; Thorson: players are expected to die, learn, succeed ([Vice](https://www.vice.com/en/article/celeste-difficulty-assist-mode/)).
- Optional layers: strawberries behind harder routes, cassette tapes unlock B-sides, finishing all B-sides unlocks C-sides, crystal hearts, golden strawberries ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game))). Branching paths lead to optional challenges.
- Origin: a PICO-8 prototype built in about 3 days in August 2015 (Celeste Classic, kept as a hidden minigame) ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game))).

## Abilities and player possibilities
- Verbs: run, jump (variable height), wall jump, wall climb with limited stamina, and one 8-direction air dash ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game))). The team kept the core moveset minimal to evoke bouldering and drew stamina from climbing.
- Dash is a resource: `StartDash` does `Dashes = Max(0, Dashes - 1)`, `CanDash` needs dashes > 0 and cooldown <= 0; `RefillDash()` fires on landing and on boosters, launches, star fly, summit launch, dream-dash end ([Player.cs](https://raw.githubusercontent.com/NoelFB/Celeste/master/Source/Player/Player.cs)). Green gems refill mid-air; Farewell adds double-dash gems.
- Tech built on state interactions: a horizontal dash plus jump within the grace window triggers a super jump; an upward dash plus jump near a wall triggers a super wall jump; a down-diagonal dash landing on the ground becomes a slide (the wavedash family) ([Player.cs](https://raw.githubusercontent.com/NoelFB/Celeste/master/Source/Player/Player.cs)). The game teaches the super wall jump in-game; crouch dash (dash down, release within about 4 frames) and pause buffering were fan-discovered and later made official ([Vice speedrun](https://www.vice.com/en/article/how-celeste-found-success-in-embracing-speedrunners-who-broke-the-game/)).
- Terrain objects extend the verb set without new buttons: dream blocks, moving blocks, bubbles, dash-triggered platforms, jellyfish parachutes and pufferfish launchers in Farewell ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game))).
- Mastery ceiling: speedrun tech (crouch dash, super wall jump, pause buffering) and B/C-side rooms; speedrunners build routes from the same 3 verbs.

## Progression and balancing
Primary constants (source, units: px, px/s, s) ([Player.cs](https://raw.githubusercontent.com/NoelFB/Celeste/master/Source/Player/Player.cs)):
- MaxRun 90, RunAccel 1000, AirMult 0.65, Gravity 900, MaxFall 160, FastMaxFall 240, HalfGravThreshold 40 (gravity halves near the apex).
- JumpSpeed -105, VarJumpTime 0.2 (hold for height), JumpHBoost 40, JumpGraceTime 0.1 (coyote), CeilingVarJumpGrace 0.05.
- DashSpeed 240, DashTime 0.15, DashCooldown 0.2, EndDashSpeed 160. Derived: a dash covers about 36 px, so about 4.5 of an 8 px tile.
- Stamina: ClimbMaxStamina 110; climbing up costs 45.45/s, hanging costs 10/s, a climb jump costs 27.5. Derived: about 2.4 s of climbing up, about 11 s hanging, or 4 climb jumps from a full bar.
- Corner correction: UpwardCornerCorrection 4 px, DashCornerCorrection 4 px; WallJumpForceTime 0.16; WallSlideTime 1.2 with WallSlideStartMax 20.
- Freeze frames: 0.05 s on dash start, 0.1 s on explode launch.
- Difficulty ladder per chapter: A-side (story), B-side (harder remix), C-side (short and very hard), plus Farewell, which was planned as 30-50 super-difficult screens recombining objects (Special Zone inspiration from Super Mario World) ([Shacknews](https://www.shacknews.com/article/115217/how-celeste-chapter-9-was-inspired-by-super-mario-world)).
- Assist Mode (added late, renamed from "Cheat Mode"): game speed, stamina, number of air dashes, invincibility ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game)), [Vice](https://www.vice.com/en/article/celeste-difficulty-assist-mode/)). Berry: coding took a couple of days, balancing took playtesting. The game recommends playing without it first.
- Developers aimed for difficulty that feels fair and matches player intent, with harder challenges having clearer solutions ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game))).

## Story and quest design
- Linear climb up Celeste Mountain; each chapter has a theme and a set-piece mechanic. Story draws on Thorson's depression and anxiety; the ending was undecided for most of development and Madeline is not "fixed" but learns to coexist with anxiety ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game))).
- Mechanics carry metaphor: stamina and the dash as limited resources against panic; the dream/mirror chapters externalize self-doubt (recall).
- Optional content is mechanical (B-sides, hearts, strawberries) rather than narrative quests; Farewell is built around a narrative step as well as a mechanical one: "it just wouldn't feel whole unless it took Madeline somewhere new narratively as well" ([Shacknews](https://www.shacknews.com/article/115217/how-celeste-chapter-9-was-inspired-by-super-mario-world)).

## Enemy and opponent intelligence
- There are almost no enemies; hazards are static or patterned terrain (spikes, spinners, seekers, falling blocks, moving blocks) (recall for the full list).
- Because hazards are deterministic, rooms are puzzles with fixed solutions; room difficulty is the execution requirement, not AI.
- The "opponent" is the player's own panic; chapter 5-style chase sequences use timed pacing (recall).

## Feel
- Custom physics (no off-the-shelf engine) so outcomes can be predetermined for specific situations; pixel art chosen because it communicates information clearly ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game))). Collision is integer AABB with subpixel remainder accumulation, pushing before carrying, and squish kills ([Maddy's physics article](https://maddymakesgames.com/articles/celeste_and_towerfall_physics/index.html)).
- Forgiveness stack: coyote time 0.1 s (about 6 frames at 60 fps, derived), buffered jump (exact time not retrieved; (recall) 0.08 s), corner correction 4 px, wall-jump leniency, half gravity at the jump apex ([Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game)), [Player.cs](https://raw.githubusercontent.com/NoelFB/Celeste/master/Source/Player/Player.cs)).
- Hit stop: 0.05 s freeze on dash start gives weight.
- Respawn is fast (0.6 s) so retries keep flow; screens are small so the whole problem is readable at once.
- Hair color shows dash availability (recall, cross-checked only in memory).

## Primitives to steal
- **Single Dash Resource** - one air dash, refilled by landing or a gem; dash is 0.15 s at 240 px/s with 0.2 s cooldown. Why: one scarce resource makes every route a planning problem. Not when you want freeform movement or many resources.
- **Forgiveness Stack** - coyote 0.1 s, jump buffer, 4 px corner correction, half-gravity apex, invisible to the player. Why: precision feels fair; death is felt as the player's fault. Not when precision is the sport (leave some out in hardcore modes).
- **Cheap Failure Loop** - single-screen rooms, 0.6 s respawn, checkpoint per screen. Why: attempts per minute drive learning. Not when failure carries narrative or economic cost.
- **Assist Dials, Not Levels** - independent toggles (game speed, stamina, dashes, invincibility) rather than Easy/Normal/Hard, with a recommendation to try default first. Why: players tune only the part blocking them without a stigma label. Not when competitive fairness or leaderboards are central.
- **Stamina Budget** - climbing 110 units that cost per second up, per second hanging, and per jump. Why: a continuous resource creates route choice. Not when time pressure is already high and a second resource would stack.
- **Light-Touch Tech Policy** - leave emergent movement tech in, patch only regressions, make fan finds official. Why: community extends mastery for free. Not when exploits break an economy or multiplayer.

## What the designers said
- Thorson: "From my perspective as the game's designer, Assist Mode breaks the game," yet the goal is a fluid experience where players float between loosely defined difficulty levels ([Vice](https://www.vice.com/en/article/celeste-difficulty-assist-mode/)).
- Thorson on speedrunners: the team takes a "light touch," aims to remove unnecessary friction and hopes the speedrun can become static ([Vice speedrun](https://www.vice.com/en/article/how-celeste-found-success-in-embracing-speedrunners-who-broke-the-game/)).
- Thorson on Farewell: first imagined as 30-50 screens recombining objects in super-difficult ways, then pushed to take Madeline somewhere new narratively ([Shacknews](https://www.shacknews.com/article/115217/how-celeste-chapter-9-was-inspired-by-super-mario-world)).

## Sources
[Wikipedia](https://en.wikipedia.org/wiki/Celeste_(video_game)) (two chunks); [Player.cs source (two chunks)](https://raw.githubusercontent.com/NoelFB/Celeste/master/Source/Player/Player.cs); [Maddy's physics article](https://maddymakesgames.com/articles/celeste_and_towerfall_physics/index.html); [Vice: Assist Mode](https://www.vice.com/en/article/celeste-difficulty-assist-mode/); [Vice: speedrunners](https://www.vice.com/en/article/how-celeste-found-success-in-embracing-speedrunners-who-broke-the-game/); [Shacknews: Chapter 9](https://www.shacknews.com/article/115217/how-celeste-chapter-9-was-inspired-by-super-mario-world).
