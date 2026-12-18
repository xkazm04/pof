# Firewatch (2016, Campo Santo)
> Researched 2026-12-18. Web search budget was exhausted mid-lane, so only fetched pages are cited; the GDC talk page gave an abstract, not slides. (recall) marks unverified memory.

## Core loop and session shape
- First-person adventure in Shoshone National Forest, Wyoming, 1989; no combat or puzzles ([Wikipedia: Firewatch](https://en.wikipedia.org/wiki/Firewatch)).
- Loop: walk, find something, radio Delilah, pick a line or stay silent, repeat; new areas open as the story advances; supply caches contain items like ropes that unlock access (Wikipedia).
- Navigation uses a compass and a physical map Henry annotates, no persistent HUD map (Wikipedia).
- Post-game: free-roam with a day-night cycle and a developer commentary mode with cassette listening stations (Wikipedia).
- Plot progresses day by day: arrival and fireworks, a cut communication line, missing teens, wildfire, an impostor call, Brian's body, evacuation and goodbye by radio (Wikipedia plot sequence).

## Abilities and player possibilities
- Verbs: walk, climb with found rope, pick up and store objects (including a disposable camera), read the map, use the walkie-talkie (Wikipedia).
- Dialogue: when Henry discovers objects or environments you pick from several lines or say nothing; choices shape the tone of Henry's relationship with Delilah (Wikipedia).
- The system began as an "interrupt-heavy bark system" and grew into longer conversations that can restart and be interrupted at any time ([GDC Vault: Do You Copy?](https://gdcvault.com/play/1024000/Do-You-Copy-Dialog-System), speakers Patrick Ewing of Campo Santo and William Armstrong of Unity).
- Limits: you cannot change the ending, only the relationship tone (Wikipedia Analysis section).

## Progression and balancing
- No numbers; balance is of content scope. 11 people (8 in-house, 3 remote), Unity, one open world split into smaller scenes by discipline so art, design and lighting could work in parallel (Wikipedia).
- Environment cost control: 23 tree types reused thousands of times, a custom shader simplifies distant foliage, gullies and rocks break sightlines so unloaded areas are not visible (Wikipedia).
- Design cut: Anderson said gear-gated Metroidvania-style paths were wanted, but dialogue would change if events happened out of order, so optional exploration was heavily cut (Wikipedia).
- Planned multi-character conversations (e.g. hikers) were dropped for cost and schedule (Wikipedia).
- Sales: 500k+ in a month, 1M+ in year one, 2.5M+ by 2018 (Wikipedia). Metacritic PC 81, PS4 76, Xbox One 85, Switch 87.

## Story and quest design
- Mystery told by radio; the relationship with Delilah is the real arc, the plot is fixed (Wikipedia).
- Real-time events during exploration meant the team could not rely on notes or manmade objects to convey information without breaking immersion (Wikipedia).
- Playtesting was hard because testers needed large chunks of the game for context, so it was built roughly in linear story order; rerecording dialogue in home studios was quick, which let the team revise later parts from tester behavior (Wikipedia).
- Lineage: the walkie-talkie was inspired by Atlas in BioShock and by The Walking Dead's dialogue system (Wikipedia). Telltale lesson: relational consequences avoid scripting events not every player sees ([Game Developer: TWD](https://www.gamedeveloper.com/design/how-the-walking-dead-limits-player-choice-and-why-that-s-a-good-thing-)); Vanaman and Rodkin co-wrote TWD S1 ([Wikipedia: Telltale](https://en.wikipedia.org/wiki/Telltale_Games)).

## Enemy and opponent intelligence
- No enemies. The "director" is the dialogue system: it chooses the next line from earlier actions and must handle interruptions and restarts, and the GDC abstract frames it as a data-driven system that handles growing complexity (GDC Vault).
- Threat is environmental: fire, weather, the unseen watcher Ned (Wikipedia plot).

## Feel
- Voice is the character: Cissy Jones (Delilah) and Rich Sommer (Henry) recorded in separate studios and held conference calls to build rapport, deliberately not meeting during production (Wikipedia).
- No lip sync and minimal character animation, an economy that works because the partner is only a voice (Wikipedia).
- Art: Olly Moss painted the look, modeled on New Deal-era National Park Service posters (Wikipedia).
- Critique: repeated or mistimed lines sometimes broke immersion; PS4 technical issues (Wikipedia).

## Primitives to steal
1. **Voice-only partner.** Rule: one NPC the player only hears. Why: no animation cost, high intimacy. Not when: the NPC must show action.
2. **Silent-able prompts at discovery.** Rule: every newly found thing may offer 2-4 lines or silence; silence is a valid option. Not when: the player cannot tell options are timed.
3. **Interruptible barks that grow into conversations.** Rule: start from short interruptible barks, build restartable long scenes on top ([GDC abstract](https://gdcvault.com/play/1024000/Do-You-Copy-Dialog-System)). Not when: strict scripted order is required.
4. **Fixed plot, variable relationship.** Rule: choices alter tone and later lines, never the ending. Why: cheapest honest consequence for 11 people. Not when: you advertise world-changing choice.
5. **Order-lock to protect dialogue.** Rule: gate areas so dialogue never plays out of order (cut Metroidvania gates). Not when: exploration is the draw.
6. **Annotatable physical map.** Diegetic navigation instead of a HUD marker.

## What the designers said
- Vanaman described Henry and Delilah as versions of himself, so they were easy to write ([Wikipedia](https://en.wikipedia.org/wiki/Firewatch)).
- Anderson: dialogue would change if events happened out of order, so optional exploration was cut (same).
- GDC 2017 abstract: the dialogue system and the game were built around each other ([GDC Vault](https://gdcvault.com/play/1024000/Do-You-Copy-Dialog-System)).

## Sources
- https://en.wikipedia.org/wiki/Firewatch
- https://en.wikipedia.org/wiki/Campo_Santo_(company)
- https://gdcvault.com/play/1024000/Do-You-Copy-Dialog-System
- https://en.wikipedia.org/wiki/Sean_Vanaman
- https://www.gamedeveloper.com/design/how-the-walking-dead-limits-player-choice-and-why-that-s-a-good-thing-
- https://en.wikipedia.org/wiki/Telltale_Games
- (empty: GamesRadar Vanaman interview returned only a title)
