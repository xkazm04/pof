# Citizen Sleeper (2022, Jump Over The Age)
> Deep pass 2026-12-18. Source quality note: the Game Developer interview URL returned only an index page and the Epic CS2 interview was 403; rules come from Wikipedia, Steam, and a Rascal interview. (recall) = unverified memory.

## Core loop and session shape
- Each in-game day ("cycle") the player rolls a pool of dice and places them into tasks and conversations; higher numbers generally mean better outcomes ([Wikipedia: Citizen Sleeper](https://en.wikipedia.org/wiki/Citizen_Sleeper)).
- Goal each cycle is to survive to the next, sometimes under time pressure ([Steam](https://store.steampowered.com/app/1578650/Citizen_Sleeper/)).
- The player must keep working to feed themselves and maintain a degrading robot body that needs specialized materials ([Wikipedia](https://en.wikipedia.org/wiki/Citizen_Sleeper)).
- Single hub station, one-person studio (Gareth Damian Martin), with free chapters Flux (Jul 2022), Refuge (Oct 2022), Purge (Mar 2023).

## Abilities and player possibilities
- The one verb is "place a die". Depth comes from where. Five skills grow through play and unlock perks: Engineer, Interface, Endure, Intuit, Engage ([Steam](https://store.steampowered.com/app/1578650/Citizen_Sleeper/)).
- Skills modify rolls so a coin flip becomes near-certain success; the daily pool is rolled up front, so players see the dice before committing ([Rascal](https://www.rascal.news/tracing-citizen-sleepers-circuitous-vector-from-tabletop-to-hit-video-game/)).
- "Push" spends the character's body/condition to push a roll to a better outcome (Rascal, borrowed from Blades in the Dark).
- Later hacking uses dice against the station cloud; lower numbers are most useful on the data-cloud side ([Wikipedia](https://en.wikipedia.org/wiki/Citizen_Sleeper), [Steam](https://store.steampowered.com/app/1578650/Citizen_Sleeper/)).
- Reading of dice outcomes (recall): the numeral maps to bands, with 1 the worst, and condition (body health) reduces pool size and energy is a separate spendable.

## Progression and balancing
- d6 dice, five skills ([Rascal](https://www.rascal.news/tracing-citizen-sleepers-circuitous-vector-from-tabletop-to-hit-video-game/)). Specific pool sizes per condition tier are (recall).
- Clocks: "Clocks track your progress and the actions of others", e.g. becoming a local at the bar or protecting a friend from enforcers ([Steam](https://store.steampowered.com/app/1578650/Citizen_Sleeper/)). Martin: a filled clock on the table hits harder than a progress bar even though the maths is similar (Rascal).
- Drives replace fixed quests: you pursue stories that matter to you (Steam).
- Sequel contrast (verified, CS2): stress builds on pushes; high stress damages dice, a die at three damage is unusable until repaired; at full stress a glitch die appears with an 80% chance of a negative result and a 20% chance of the best outcome ([Wikipedia: CS2](https://en.wikipedia.org/wiki/Citizen_Sleeper_2:_Starward_Vector)).
- Early drafts called dice "energy cores"; Martin dropped the label because it weakened the link to luck and precarity (Rascal).

## Story and quest design
- Drives and clocks structure the content; there is no quest log of required steps (Steam).
- Multiple endings by choice: Lem and Mina have four endings (refuse Castor, hide tickets, give them away and stay, or travel with them); Ethan and Maywick depend on whether a tracker is removed in time; Ankhita and Gardener offers end the game when accepted ([Wikipedia](https://en.wikipedia.org/wiki/Citizen_Sleeper)).
- Themes come from gig-economy and debt experience: "tell a story at capitalism's periphery" (Wikipedia).
- Character arcs are rolled out per cycle: each NPC progresses on their own clock whether or not you help (recall, consistent with the "actions of others" clocks above).

## Enemy and opponent intelligence
- Hunters pursue the Sleeper and you must escape them ([Steam](https://store.steampowered.com/app/1578650/Citizen_Sleeper/)). The opponent is a clock plus a place to avoid, not a combat AI.
- Failing a push or a roll costs body/time, not a game over in most cases (recall).

## Feel
- Physical-feeling dice, a panel UI, and a text-heavy delivery with a lo-fi illustrated style by Guillaume Singelin ([Wikipedia](https://en.wikipedia.org/wiki/Citizen_Sleeper)).
- The design goal was to expose variables so players can intervene without undermining the fiction (Rascal).
- Pre-rolled pool gives control "before they commit" (Rascal).

## Primitives to steal
- **Pre-rolled pool, placed by the player**: roll N d6 at the start of a cycle, show all, let the player assign each die to an action. Why: randomness is visible and the decision is allocation, not luck. Do not use when actions need real-time pacing.
- **Clock for everything with a future**: a segmented bar for progress and for NPC plans. Why: consequences are legible and tunable by segment count. Do not use for instant outcomes.
- **Push-for-stress**: spend body/stress to improve a roll, with a hard cap and a punishing overflow (CS2: glitch die 80/20). Why: voluntary risk. Do not use if stress recovery is cheap, it removes the tension.
- **Drives over quests**: let the player adopt long-run interests that spawn clocks. Why: less authored linearity, replay value. Do not use when the plot needs a fixed critical path.
- **Small variable set, big fiction**: Martin's Blades-in-the-Dark lesson that a game with few variables can run a city ([Rascal](https://www.rascal.news/tracing-citizen-sleepers-circuitous-vector-from-tabletop-to-hit-video-game/)).

## What the designers said
- Martin: clocks filled by hand have a stronger effect than a video-game progress bar of the same mechanics ([Rascal](https://www.rascal.news/tracing-citizen-sleepers-circuitous-vector-from-tabletop-to-hit-video-game/)).
- Martin: the aim was to show variables to the player and allow intervention without breaking the fiction (same).
- Martin wanted to "tell a story at capitalism's periphery" ([Wikipedia](https://en.wikipedia.org/wiki/Citizen_Sleeper)).

## Sources
- [Wikipedia: Citizen Sleeper](https://en.wikipedia.org/wiki/Citizen_Sleeper)
- [Wikipedia: Citizen Sleeper 2](https://en.wikipedia.org/wiki/Citizen_Sleeper_2:_Starward_Vector)
- [Steam page](https://store.steampowered.com/app/1578650/Citizen_Sleeper/)
- [Rascal: Tracing Citizen Sleeper's circuitous vector](https://www.rascal.news/tracing-citizen-sleepers-circuitous-vector-from-tabletop-to-hit-video-game/)
- [Wikipedia: Blades in the Dark](https://en.wikipedia.org/wiki/Blades_in_the_Dark) (stress and dice only)
- Opened but empty: [Game Developer interview URL](https://gamedeveloper.com/business/how-citizen-sleeper-was-inspired-by-tabletop-rpgs-and-gig-work) (index page).
