# Burnout 3: Takedown (2004, Criterion Games / EA)
> Deep pass 2026-12-18. Four pages read in full (Wikipedia x2, PlayStation Blog level teardown, IBTimes on Criterion's blog). GamesSpot, GamesRadar, Retro Gamer and TCRF fetches failed (403/404/526 or truncated). (recall) marks unverified memory; no numeric damage or odds tables for this game were found.

## Core loop and session shape
- Drive dangerously (drifting, near misses, oncoming lanes) to earn boost, spend boost, ram rivals into walls for Takedowns that refill and extend the meter ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)).
- World Tour is 173 events across ten locations (US, Europe, Asia) with medals per event; event types include Grand Prix, Face-Off, Burning Lap, Eliminator, plus Road Rage and Crash ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)). 67 cars in speed classes, unlocked by medals and milestones such as takedown counts or crash damage totals (same).
- Sessions are 2-4 minute events, restartable; Crash mode is a one-junction puzzle of 100 junctions (same).
- Internal framing: "fighting through traffic" rather than "racing through traffic" ([Wikipedia series](https://en.wikipedia.org/wiki/Burnout_(series))).

## Abilities and player possibilities
- Verbs: steer, drift, boost, ram (Takedown), traffic dodge, Impact Time and Aftertouch steering of a wrecked car, Crashbreaker detonation in Crash mode ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)).
- Boost is earned by drifting, near misses and oncoming lanes and, unlike earlier games, can be used immediately instead of only when full ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)). A Takedown fills the meter and can add a segment, up to four times the initial size (same).
- Risk/reward: losing a crash costs boost and removes a bonus segment; an Aftertouch Takedown cancels that penalty (same). So being wrecked is a second chance to score.
- Boost is only about 10% extra speed but feels far faster because of camera widening and roadside density ([PlayStation Blog](https://blog.playstation.com/archive/2017/08/31/classic-levels-deconstructed-burnout-3-takedowns-blistering-alpine-track)).
- Crash mode: power-ups give cash, multipliers, speed boost or a Crashbreaker; a Heartbreaker power-up lowers score; Crashbreaker unlocks after a set number of vehicles are involved ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)).
- Mastery ceiling: chain boosts through oncoming traffic, steer aftertouch with intent, and set up multi-vehicle crashes. Ward's PlayStation Blog line: wide roads let players "weave through traffic and chain boosts" (paraphrase, same page).

## Progression and balancing
- Unlock model: medals unlock events and cars; car classes unlock by milestones (takedown counts, crash damage totals) ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)).
- Scale tuning: road width was doubled so players could drift without constant wall contact; the team then doubled car speeds to keep the feeling of velocity ([PlayStation Blog](https://blog.playstation.com/archive/2017/08/31/classic-levels-deconstructed-burnout-3-takedowns-blistering-alpine-track)).
- Performance budget: driving at 60 fps, crash sequences at 30 fps with extra debris ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)). Crash is treated as a different render budget from driving.
- Rubber-banding is listed for the game in Giant Bomb's concept page per a search summary, but the page returned 403, so no implementation details are claimed here.

## Story and quest design
- No story. The world tour is a medal ladder across locations; the DJ radio frame (DJ Stryker, 40+ licensed songs) supplies tone ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)). Locations carry identity via landmarks: the Alpine track uses firs, crags, castle and a toll booth, built so players absorb the theme subconsciously ([PlayStation Blog](https://blog.playstation.com/archive/2017/08/31/classic-levels-deconstructed-burnout-3-takedowns-blistering-alpine-track)).
- Each event type is a rules remix of the same drive: Face-Off is a head-to-head against a rival car you then can take, Eliminator drops last place (recall), Road Rage is takedown count within a time limit ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown) for Road Rage).

## Enemy and opponent intelligence
- Ramming a rival makes it hostile, shown by a coloured arrow above the car ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)). That is a visible grudge state.
- Criterion's own blog: takedowns forced extra AI work so opponents could "battle" as well as race, and they judged the cost worth it ([IBTimes](https://www.ibtimes.co.uk/burnout-creators-criterion-explain-origin-takedowns-new-blog-1504618)). The same page says the design doc originally called them Knockouts.
- Traffic is a hostile obstacle; the "traffic check" (hit smaller vehicles without crashing) came in Burnout Revenge, not in 3 ([Wikipedia series](https://en.wikipedia.org/wiki/Burnout_(series))).
- Online, Impact Time is disabled ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)); a mechanic that stalls time cannot exist in a shared sim.

## Feel
- Wide-angle camera, widened further when boosting; dense lamp posts, trees and billboards flash by to sell speed; geometry streamed from DVD to hold 60 fps on PS2 ([PlayStation Blog](https://blog.playstation.com/archive/2017/08/31/classic-levels-deconstructed-burnout-3-takedowns-blistering-alpine-track)).
- Ramps: the car is "killed" on contact with a ramp because physics would otherwise push it back down ([Wikipedia](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)). A crash is an acceptable answer to a physics edge case.
- Real-time radiosity lighting, rendering 50-100% faster than Burnout 2 (same).
- Crash slow-motion plus a steering window converts the worst moment into agency.

## Primitives to steal
1. **Spend-as-you-earn boost, extendable bar.** Boost works at any fill; each Takedown extends capacity up to 4x. Why: no dead time while waiting for "full"; capacity growth is the progress curve. Not for games where the resource should be rationed.
2. **Aftertouch (post-failure agency).** On a crash, slow time and let the player steer the wreck; a hit cancels the penalty. Why: failure becomes a skill test, so penalties stay legible. Not for online or when wrecks must be final.
3. **Perceived-speed over real-speed.** 10% real boost, wide FOV, roadside density; widen roads 2x and car speed 2x. Why: feel is cheap compared with raw speed. Not for sims.
4. **Visible grudge flag.** A coloured arrow marks an angry rival after you ram it. Why: AI state is readable, so counters are skill. Not if AI cannot back it with changed behaviour.
5. **Puzzle-shaped crash mode.** One junction, a cash score, Crashbreaker after N vehicles. Why: the destruction is a skill toy with a clear score. Not where cars are expensive to author.

## What the designers said
- Alex Ward on track design: "The tracks are built around how the cars slide" ([PlayStation Blog](https://blog.playstation.com/archive/2017/08/31/classic-levels-deconstructed-burnout-3-takedowns-blistering-alpine-track)).
- Chris Walley on boost: it adds only about 10% speed "but it doesn't feel like it" (same).
- Criterion's blog: the team worried takedowns would undermine pure racing and require obstacles and extra AI; the answer to each was yes, and it was worth it ([IBTimes](https://www.ibtimes.co.uk/burnout-creators-criterion-explain-origin-takedowns-new-blog-1504618)).

## Sources
- [Wikipedia: Burnout 3: Takedown](https://en.wikipedia.org/wiki/Burnout_3:_Takedown)
- [Wikipedia: Burnout (series)](https://en.wikipedia.org/wiki/Burnout_(series))
- [PlayStation Blog: Alpine track deconstructed](https://blog.playstation.com/archive/2017/08/31/classic-levels-deconstructed-burnout-3-takedowns-blistering-alpine-track)
- [IBTimes on Criterion blog](https://www.ibtimes.co.uk/burnout-creators-criterion-explain-origin-takedowns-new-blog-1504618)
