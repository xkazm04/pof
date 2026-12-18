# Rocket League (2015, Psyonix)
> Research note: the search budget ran out; Liquipedia, Fandom, GDC pages and JIKGuard returned 403/402 or index pages. Readable: Wikipedia (Rocket League, Battle-Cars) and the Game Developer rocket-jumping deep dive. Physics numbers are (recall).

## Core loop and session shape
- Teams of 1 to 4 drive rocket cars to knock a ball into the goal; matches last about five minutes with sudden-death overtime ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).
- Ranked playlists with tiers: wins raise, losses lower. Season mode vs AI; Custom Training added December 2016 ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).
- Mutators change gravity, ball size, speed, bounciness ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).
- Variant modes: Snow Day, Hoops, Rumble (power-ups), Dropshot, Spike Rush, Gridiron, Knockout (3 lives, Attack/Block/Grab rock-paper-scissors, Sudden KO after 6 minutes) ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).

## Abilities and player possibilities
- Verbs: drive, jump, double jump, boost, air-roll, hit the ball. Boost applies a force at the rear of the car, which is itself a physics object ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-)).
- Boost began as a player-controlled turbo in Battle-Cars; pitching up after a jump and boosting lets players go in any direction, "straight up" included ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-)).
- Boost is a fuel resource refilled by pickups ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-)). Pad sizes (about 12 small, 100 large) and burn rate are (recall).
- Mastery ceiling: stopping momentum mid-air to hover over the ball takes skill, intentionally ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-)). Flip resets, wave dashes and ceiling shots emerged from the physics (recall).
- Demolition: Spike Rush uses touch-to-demolish ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)); in standard play, supersonic bumps demolish and the victim respawns after a delay (recall).

## Progression and balancing
- Cosmetic-only economy: crates (Sept 2016) replaced by Blueprints (Dec 2019) after regulatory concern; credits as premium currency; Rocket Pass since Sept 2018 with free and paid tracks; trading removed Dec 2023 ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)). Gameplay is never sold.
- Skill progression is rank only; MMR formulas not found.
- Scale: 120,000 concurrent at launch (July 2015), 5 million downloads in a month, 50 million players by Sept 2018 ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).
- Psyonix slowed the pace and encouraged team play versus Battle-Cars, which was judged too hardcore ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).

## Story and quest design
- No story. Progression is Season mode and the ranked ladder; Battle-Cars had mini-games and AI tournaments ([Battle-Cars](https://en.wikipedia.org/wiki/Supersonic_Acrobatic_Rocket-Powered_Battle-Cars)).
- Narrative lives in the esports layer: RLCS from 2016, X Games debut July 2017 ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).

## Enemy and opponent intelligence
- Humans are the opposition. Bots exist in Season and Custom Training, where players set ball paths and opponent behaviour ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)). Bot tiers (Rookie / Pro / All-Star) are (recall).
- Psyonix built its own dedicated server network for cross-platform play and better matchmaking ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).
- No anti-snowball rule in the core mode; comebacks come from short matches and a physical ball that rewards defence (recall).
- Rumble offers random power-ups (e.g. ball freeze) as opt-in chaos; Psyonix rejected power-ups for the core ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).

## Feel
- Physics built on Bullet inside UE3/PhysX, allowing state resync for online play; frame rate raised from 30 to 60 fps ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)). A 120 Hz fixed tick is in the earlier pass's GDC summary but was not re-read (recall).
- Hagewood prefers the simulation "as pure as possible" over faked physics ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-)).
- Ball cam and target camera keep the ball in view (recall).
- Readability: the ball is much larger than the car ([Battle-Cars](https://en.wikipedia.org/wiki/Supersonic_Acrobatic_Rocket-Powered_Battle-Cars)).

## Primitives to steal
- **Physics-pure propulsion for a skill ladder.** Rule: one force-based verb (boost), no scripted assists. Skill scales because the sim stays honest ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-)). Avoid: when you cannot afford deterministic physics.
- **Reject the limited gadget.** Psyonix dropped a grappling hook prototype because players defaulted to the same moves, while rocket jumping scaled with skill ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-)).
- **Five-minute match with overtime.** Short cycles feed ranked loops ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).
- **Mutator layer.** Expose gravity, ball size, speed as lobby toggles to mint modes cheaply ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).
- **Cosmetic-only monetisation** with free gameplay updates ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)). Avoid: games without persistent identity expression.
- **Slow the pace to widen the funnel** ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).

## What the designers said
- Hagewood on keeping physics pure and rocket-jump scaling ([Game Developer](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-)).
- Hagewood said Battle-Cars was seen as "too hardcore" for novices; Corey Davis called its name "the worst game name of all time" ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).
- Dunham argued cross-platform play keeps player bases stable across console generations ([Wikipedia](https://en.wikipedia.org/wiki/Rocket_League)).

## Sources
- [Rocket League](https://en.wikipedia.org/wiki/Rocket_League) (read in chunks), [Battle-Cars](https://en.wikipedia.org/wiki/Supersonic_Acrobatic_Rocket-Powered_Battle-Cars), [Game Developer deep dive](https://gamedeveloper.com/design/game-design-deep-dive-rocket-jumping-in-i-rocket-league-i-).
- Unreachable: GDC physics talk, Liquipedia, Rocket League Fandom, Psyonix interviews.
