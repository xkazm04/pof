# Halo: Combat Evolved (2001, Bungie)
> Deep pass 2026-12-18. Primary source: the 2002 GDC slides "The Illusion of Intelligence" (Butcher and Griesemer), read as extracted text. Halo 2 AI paper used only for the lineage of the system. (recall) = unverified.

## Core loop and session shape
- "30 seconds of fun": a recurring combat loop of gun, grenade, melee, vehicle, repeated while varying environments, weapons, vehicles and enemy mixes; Griesemer: a "3-second loop inside a 30-second loop inside a 3-minute loop" (AI decisions ~30 s, mission scripting ~3 min) ([Engadget](https://www.engadget.com/2011-07-14-half-minute-halo-an-interview-with-jaime-griesemer.html)).
- Division of labour from the slides: designers own the 3-minute scope, racial personalities and strategic purpose; code owns the 30-second scope, intelligent decisions and instant reactions ([GDC02 slides](https://www.jmeiners.com/shamans/papers/ai/the_illusion_of_intelligence.pdf)).
- 10 campaign missions (Pillar of Autumn to The Maw) ([Halopedia](https://www.halopedia.org/Halo:_Combat_Evolved)); checkpoint-based death reload ([Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved)).
- Technical envelope of the AI: 20-25 actors, 2-4 vehicles, about 15% of Xbox CPU, two-player co-op ([slides](https://www.jmeiners.com/shamans/papers/ai/the_illusion_of_intelligence.pdf)).

## Abilities and player possibilities
- Carry only two weapons; recharging energy shield over fixed health with health packs; fragmentation grenade (bounces, quick) and plasma grenade (sticks); melee and grenade without holstering; vehicles Warthog, Scorpion, Ghost, Banshee ([Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved), [Halopedia](https://www.halopedia.org/Halo:_Combat_Evolved)).
- Sandbox triangle: gun, grenade and melee as three always-available verbs (the "golden triangle" label is community; no source fetched, recall). Weapons split by faction: UNSC bullets strong vs health, Covenant plasma strong vs shields (assault rifle is weak vs energy shields, [Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved)).
- Vehicles: Warthog turn rate linked to speed so it is easier to control at top speed and feels faster; this change shipped in Halo 2 ([Engadget](https://www.engadget.com/2011-07-14-half-minute-halo-an-interview-with-jaime-griesemer.html)). Vehicle damage goes to the driver for Warthog and Scorpion; Ghost and Banshee can be destroyed ([Halopedia](https://www.halopedia.org/Halo:_Combat_Evolved)).
- Mastery: grenade jumps to reach the Silent Cartographer island from above, Warthog door skip ([Halopedia](https://www.halopedia.org/The_Silent_Cartographer_(level))).

## Progression and balancing
- No XP or build; the curve is encounter mix. Griesemer: Halo has no dynamic difficulty; the AI waits to see how hard you push and pushes back ([Engadget](https://www.engadget.com/2011-07-14-half-minute-halo-an-interview-with-jaime-griesemer.html)).
- Difficulty design: "smarter = tougher, tougher = smarter" and consistent challenge via negative reinforcement (discourage boring tactics, reward experimentation). Playtest data: with weak enemies 36% found it too easy and only 8% rated enemies "very intelligent" (72% "not intelligent"); with tougher enemies 92% said "about right" and 43% rated them very intelligent ([slides](https://www.jmeiners.com/shamans/papers/ai/the_illusion_of_intelligence.pdf)).
- Legendary vs Normal: enemy health doubled, player shields at half resistance, shields recharge twice as fast, enemies fire much faster and more accurately, grenade timers halved, twice the Elites and Grunts ([Halopedia Legendary](https://www.halopedia.org/Legendary)). Heroic: shields 75% of normal, more and higher-rank enemies, smarter AI (series-wide summary, [Halopedia Heroic](https://www.halopedia.org/Heroic)).
- Player shield/health constants not retrieved (recall: 75/75 style values; do not rely).

## Story and quest design
- Linear missions with a twist (the Flood, mid-game). Open objective ordering in Silent Cartographer: beach assault, Warthog drive, substation, shaft; some steps can happen out of order and Cortana's dialogue changes accordingly ([Halopedia](https://www.halopedia.org/The_Silent_Cartographer_(level))).
- Cut content shaped the story: original open-world plan, one level replaced by a cutscene, online multiplayer rebuilt in four months; levels reused to save time and directional arrows added after testers got lost backtracking ([Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved)). Critics faulted repetitive hallways in the second half (GameSpy, Eurogamer per the same article).
- The sandbox level "B30" was prototyped first and became The Silent Cartographer ([Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved)).

## Enemy and opponent intelligence
- Design goals (slides): intelligible (imitate the player's capabilities, transparent thought process, racial personality, obvious strategic goals, clear roles), interactive (react to the player: surprise, anger, awe; can be fooled via limited knowledge and predictable reactions; can be thwarted: breaking point, flee in terror, berserk, retreat, defensive state), unpredictable (but randomness discarded in favour of reactive AI: unpredictable player, situations, reactions).
- Knowledge model: no cheating; real perception through vision, hearing, touch; selective memory (local and crucial objects); persistent state so enemies can be fooled.
- Discarded: heavy scripting, hidden states, a "fuzzy" emotion system. Kept: cause-effect stimuli (discovery, weapon fire, damage, death), rich world simulation, unforced group behaviour.
- Decision logic: each race has a black box for action selection; enemies cause alert; behaviors activated by stimuli (charge, flee, seek cover, throw grenade, enter vehicle, check dead body); "Grunts flee easily, Elites seek cover if hurt, Jackals carry shields".
- Firing points: designer-placed, weighted by line of sight, distance to target, proximity of cover, friends and enemies, vehicles, grenades; answers "where should I be standing?". Senses via multiple ray-casts.
- Battle design: battle lines, strategic spaces with interconnectivity and killing zones, aggressive territory, retreat conditions, defensive fortification; things to avoid: subtlety, looking broken, insufficient challenge. Grunts break formation and flee when their leader dies, sometimes arming two plasma grenades to suicide-rush ([Halopedia Unggoy](https://www.halopedia.org/Unggoy)).
- Combat dialogue as legibility: 57 events, 166 dialogue types, 12 speaking characters, 5147 recorded lines; selection by priority, context, uniqueness, relevance; nearby characters can reply ([slides](https://www.jmeiners.com/shamans/papers/ai/the_illusion_of_intelligence.pdf)).
- Lineage: Halo 2 moved to a behavior DAG (~50 core behaviors, 10-20 children per parent, binary relevancy), stimulus behaviors inserted for 1-2 s, squads/areas/orders and styles (defensive, aggressive, noncombatant) ([GameDeveloper](https://www.gamedeveloper.com/programming/gdc-2005-proceeding-handling-complexity-in-the-i-halo-2-i-ai)). Halo 3: task trees assign squads to highest-priority open tasks ([GameDeveloper](https://www.gamedeveloper.com/design/combat-evolved-the-encounter-design-of-halo-3)).
- Player-side readability: charging in aggressively gets punished; careful picking-off works; hiding to recharge shields makes enemies back off rather than flush you out ([Engadget](https://www.engadget.com/2011-07-14-half-minute-halo-an-interview-with-jaime-griesemer.html)).

## Feel
- Input-assist code buffered inputs and aided aim so the game feels right on a gamepad (Griesemer, [Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved)).
- Motion tracker, heartbeat at critical health, shields as a visible, recoverable buffer give the player a clear "retreat now" signal ([Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved), [Halopedia](https://www.halopedia.org/Halo:_Combat_Evolved)).
- Vehicles in third person for pilot/gunner, first person for passengers.

## Primitives to steal
- **Recharging buffer plus scarce hard resource**: shields refill after a short no-hit window, health only from packs. Why: gives encounter-scale rhythm (engage, retreat, recover) while keeping long-term attrition. Not for: games built on attrition across a full level (use Doom-style packs).
- **Three timescales**: 3-second input loop, 30-second encounter, 3-minute scripted flow; tune each separately.
- **Firing-point selection**: designer-placed points scored by LOS, distance, cover, friends, grenades. Why: discrete answer to a continuous positioning problem, designers can shape fights. Not for: fully open maps without authored points.
- **Breaking points**: leader death or heavy loss triggers flee, berserk or suicide rush. Why: converts kills into visible shifts. Not for: games where enemies must hold ground.
- **Reactive, not random, unpredictability**: unpredictable player plus situations, no dice in AI decisions; with bark dialogue for transparency.
- **Pushback difficulty**: AI measures aggression and counter-pressures; no dynamic stat scaling.

## What the designers said
- Griesemer: there was "maybe 30 seconds of fun" repeated; the point was varying the core across spaces, weapons and enemy mixes, and if you do not nail it "you're not gonna have a great game" ([Engadget](https://www.engadget.com/2011-07-14-half-minute-halo-an-interview-with-jaime-griesemer.html)).
- Butcher and Griesemer (GDC 2002): combat behaviour is where design and code overlap, flexible systems yield emergent behaviour, "but make sure it stays fun and comprehensible" ([slides](https://www.jmeiners.com/shamans/papers/ai/the_illusion_of_intelligence.pdf)).
- Griesemer on the title: "Everyone at Bungie hated it" (Edge, via [Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved)).

## Sources
Read: [GDC02 slides PDF](https://www.jmeiners.com/shamans/papers/ai/the_illusion_of_intelligence.pdf); [Engadget Griesemer](https://www.engadget.com/2011-07-14-half-minute-halo-an-interview-with-jaime-griesemer.html); [Wikipedia](https://en.wikipedia.org/wiki/Halo:_Combat_Evolved); [GameDeveloper Halo 2 AI](https://www.gamedeveloper.com/programming/gdc-2005-proceeding-handling-complexity-in-the-i-halo-2-i-ai); [GameDeveloper Halo 3 encounter](https://www.gamedeveloper.com/design/combat-evolved-the-encounter-design-of-halo-3); [Halopedia CE](https://www.halopedia.org/Halo:_Combat_Evolved), [Legendary](https://www.halopedia.org/Legendary), [Heroic](https://www.halopedia.org/Heroic), [Unggoy](https://www.halopedia.org/Unggoy), [Silent Cartographer](https://www.halopedia.org/The_Silent_Cartographer_(level)). The bungie.org talk transcript did not load.
