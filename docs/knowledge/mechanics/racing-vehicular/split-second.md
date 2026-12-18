# Split/Second: Velocity (2010, Black Rock Studio)
> Researched 2026-12-18. (recall) = unverified memory. THIN FILE: the web search budget ran out and Time Extension, GameSpot, Eurogamer, IGN, Game Informer and others returned 403/blocked. Only two pages were actually read. Claims marked "(first-pass, not re-read)" come from the earlier snippet-based file docs/knowledge/mechanics/racing-vehicular.md, which cited Time Extension and GameSpot; they were not verified here. Needs a re-run when search access returns.

## Core loop and session shape
- Reality-TV conceit: racers compete for money and fame in a staged city set; the track is the weapon ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)).
- Race loop: drive well (jumps, mid-air overtakes, drafting, drifting) to fill a power-play meter, then trigger track events (explosions, collapsing highways, dam breaches) that hurt rivals, open shortcuts or reshape a section ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)).
- Structure: Season mode with episodes unlocking cars, tracks and modes; after Episode 12 a cutscene ends with "To be continued..." ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)). 17 tracks, mostly in or near a life-size city set; 8 players online, 2 split screen.
- Shipped May 2010 for PC, PS3, Xbox 360; Metacritic 84 PS3, 82 Xbox 360, 79 PC; critically liked yet a commercial failure (about 86,000 US copies in first 12 days) ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)).

## Abilities and player possibilities
- Verbs: steer, drift, draft, jump, trigger power play. The meter has three segments; Level 1 events unlock when one or two segments are full (blue icons), Level 2 needs a full bar (red icons). A Level 1 event costs one segment, so the choice is spend early or save for a Level 2 ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)).
- Some power plays are reusable (helicopter-dropped explosives, exploding tankers, shortcuts); others are one-use per race ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)).
- Meter fill by drifting, drafting and jumping, 2 blue + 1 red segments (first-pass, not re-read).
- Build space: car choice and unlocked events; there is no mid-race upgrade economy in the sources read.
- Mastery ceiling: timing triggers when a rival is under a collapsing structure; routing so a Level 2 reshapes the course for your lap (recall).

## Progression and balancing
- Unlock-by-season: cars, tracks and modes open through episodes; downloadable time-saver packs bypass this ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)).
- Balance design intent: last place should be one event away from the lead (first-pass, not re-read; preview claim). The mechanic that realises it: events hit whoever is ahead of the triggerer, a position-based catch-up (recall).
- Reported leader gets fewer triggers (first-pass, recall).
- Numeric data (meter fill rates, per-event damage) not found.

## Story and quest design
- Fictional TV season; the episodes are the quest list. Story told through cinematic transitions and the final "to be continued" cutscene showing unknown parties triggering power plays with construction vehicles ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)).
- The world changes during a race, so the "story" is told by the track: a city being demolished. Sequel was cancelled in Dec 2010 per an anonymous Eurogamer source; Disney closed the studio ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second), [Wikipedia Black Rock](https://en.wikipedia.org/wiki/Black_Rock_Studio)).

## Enemy and opponent intelligence
- AI opponents also trigger power plays ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)); behaviour details not found. Rubber-banding is generally suspected in the design (recall).
- Opponents are as much the track as other cars: a hazard you cannot read until the icon appears.

## Feel
- HUD minimal: lap count (or target time/score), position, and the power-play meter ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)). Meter lives on the car body, no speedometer or map (first-pass, not re-read).
- Blue/red icon colours telegraph the tier of an available event ([Wikipedia](https://en.wikipedia.org/wiki/Split/Second)).
- Camera and input forgiveness not documented in what was read.

## Primitives to steal
1. **Skill-filled meter spent on world events**: driving well fills a 3-segment meter; spend 1 segment on a small event or the full bar on a big one. Every spend is a save-vs-use decision. Needs events that are readable from far away; not for sims.
2. **Tiered event icons (blue small, red big)**: colour codes the tier so the player knows cost at a glance. Cheap UI for resource tiers.
3. **Track as weapon**: dynamic set pieces (collapsing highway, dam breach) change the route for everyone, so the last-place player can swing a race. Each set piece needs authoring and replay-safe state; costly per track. Avoid on procedural tracks.
4. **Reusable vs once-per-race triggers**: some events stay available, others are single use, so the pool of tricks has its own scarcity. Good to avoid spam.
5. **Minimal HUD with meter on the car**: remove counters except position and the one resource. Raises immersion. Not for games where telemetry is part of skill.

## What the designers said
- No developer quote was reachable. The intended framing (made as a rival to Burnout) comes from a Time Extension headline only: "the game that tried to better Burnout" ([Time Extension](https://www.timeextension.com/features/the-making-of-splitsecond-the-game-that-tried-to-better-burnout), not fetched).

## Sources
Read: [Wikipedia Split/Second](https://en.wikipedia.org/wiki/Split/Second), [Wikipedia Black Rock Studio](https://en.wikipedia.org/wiki/Black_Rock_Studio). Failed 403/blocked: Time Extension, GameSpot hands-on and review, Eurogamer, IGN, TV Tropes, Wikiwand, Destructoid, MobyGames, Fandom (402).
