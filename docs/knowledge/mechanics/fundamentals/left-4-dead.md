# Left 4 Dead (2008, Valve South / Turtle Rock)

## Core loop and session shape
- Four Survivors fight through a campaign to a safe room; the goal is to escape, not to clear the map ([Wikipedia](https://en.wikipedia.org/wiki/Left_4_Dead)). A campaign has five levels with safehouse checkpoints and lasts about 20 to 75 minutes (Wikipedia).
- Design goals stated by the AI lead: robust behaviour, competent human-player proxies (bots), replayability, dramatic pacing ([Booth GDC 2009 AI slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf)).
- Strategic bet: "a perceived gap in the market for co-op gaming" was the main project risk; multiplayer builds community and long-term sales (Counter-Strike 1.6 cited) ([Booth, Replayable Co-op slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead.pdf)).
- Versus mode (8 players) lets humans play Special Infected; Survival launched with 16 maps; single player uses 3 AI bots (Wikipedia).
- Origin: Turtle Rock's "Terror Strike" mod; Valve bought Turtle Rock Jan 10, 2008; a single large city map confused playtesters and was split into two campaigns (Wikipedia).

## Abilities and player possibilities
- Each player starts with an unlimited-ammo M1911 pistol (the only weapon usable while incapacitated), chooses SMG or pump shotgun at campaign start, finds stronger weapons later. Throwables: Molotov and pipe bomb; healing: first-aid kits and pain pills (Wikipedia).
- Incapacitated players need a teammate to help; a third incapacitation without healing is fatal; dead survivors respawn in a closet only if freed; friendly fire is on; teammates show as outlines through walls (Wikipedia).
- Limited resources (one first-aid kit, extra gun) create obvious reasons to share, with minimal sharing UI ([Replayable Co-op slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead.pdf)).
- Roles are emergent: whoever has the medkit, the Molotov, the shotgun. Player build space is small on purpose; depth is in teamwork, positioning and resource timing.
- Helplessness as a verb enabler: an incapacitated teammate gives others "the chance to be the hero"; slides say players "really enjoy helping each other" (same slides).

## Progression and balancing
- No character progression; difficulty is a setting plus the Director's pacing. Bots let designers assume a 4-player team for balance and run automated stress tests with 4 bots at accelerated time ([Booth AI slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf)).
- The pacing algorithm adjusts frequency, not amplitude: "Amplitude (difficulty) is not changed, frequency (pacing) is" (Booth AI slides).
- Mob timing on Normal: randomized interval 90 to 180 seconds; mob size grows from a minimum right after a spawn to a maximum over time so frequent mobs do not stack difficulty; Boomer vomit forces a mob and resets the interval (Booth AI slides).
- Relax period: minimal threats for 30 to 45 seconds or until the team has travelled far enough toward the next safe room; sustain peak 3 to 5 seconds after peak (same slides).
- Population counts: mob of 20 to 30 common infected; frequencies: wanderers high, mobs medium, specials medium, bosses low, weapon caches low, scavenge items medium (same slides).
- Boss events are shuffled and dealt from {Tank, Witch, Nothing}; successive repeats are not allowed; placed every N units along the escape route plus a random offset (same slides).
- Weapon caches and scavenge item groups are designer-placed candidates; the Director picks which exist, so locations are predictable but presence is not (same slides).
- Sequel numbers (L4D2): about 7,800 dialogue lines, 30 mutation modes that change core rules, Realism mode ([Wikipedia: L4D2](https://en.wikipedia.org/wiki/Left_4_Dead_2)).

## Story and quest design
- Story is told through setting and spoken lines: survivors vocalise warnings ("Behind you!", "Hunter's got Zoey!") and short goals ("The subway is just up the street"), and camaraderie ("Thanks for that") ([Replayable Co-op slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead.pdf)). Each survivor has over 1,000 recorded lines (Wikipedia).
- Back-story deliberately ambiguous (reviewer note in Wikipedia). Cutscenes were cut because they are "hard to watch over and over in a game that's built for replayability" (Doug Wood, Wikipedia).
- Structure: campaign of five levels, safe-room checkpoints, finale with a crescendo event and an escape vehicle (slides). A persistent merit/demerit system and a "Screamer" special were cut (Wikipedia).
- Narrative is "procedural": Valve's term for what the Director produces (Wikipedia).

## Enemy and opponent intelligence
- Director inputs: per-survivor "emotional intensity" as one float. Increase on damage taken (proportional), incapacitation, being pulled off a ledge, and nearby infected deaths (inversely proportional to distance). Decay toward zero over time, but not while infected are actively engaging. The team uses the max across all four ([Booth AI slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf)).
- Four-state cycle: Build Up (full threat population until peak threshold crossed), Sustain Peak (3-5 s), Peak Fade (minimal threats until intensity leaves the peak range, so the current fight can finish), Relax (30-45 s), then Build Up. Bosses are not affected by pacing (same slides).
- Spawn placement: structured unpredictability, population functions that vary in space and time with designer-set randomness. 75% of mobs come from behind the team (specials and bosses engage ahead). Specials spawn in a valid Active Area Set area not visible to survivors; Boomers spawn ahead (slow); Smokers prefer positions above the team (same slides).
- Wanderers are stored as a count per nav area, created when an area enters the Active Area Set and removed when it leaves; zeroed when an area becomes visible or in Relax; this reuses a small set of entities for hundreds of enemies (same slides).
- Special infected each address a design problem: Hunter punishes stragglers and lone wolves, Smoker pulls apart tight teams, Boomer breaks "shoot everything that moves" and forces a mob, Tank halts forward momentum and demands team focus, Witch forces stealth ([Replayable Co-op slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead.pdf)).
- Common infected climb algorithmically (obstacle traces, ledge height, mocap climb match) so the horde stays dangerous in complex geometry (Booth AI slides).
- Bots: "believable and fair" (simulated senses, aiming and reaction times), prioritise humans, never deal friendly fire, never use Molotovs, teleport to the team when no human is looking (Booth AI slides). Behaviour uses an HFSM + stack with atomic transitions and reason strings for debug output.
- Why no scripted triggers: players memorise static placement, producing a rote "optimal strategy" and a race that kills cooperation ("Avoid manually placed scripts/triggers ... when and where") (Replayable Co-op slides).

## Feel
- Dramatic Anticipation: set up event X implying event Y after a delay. Examples listed: Boomer vomit with distinctive music and vision-obscuring screen effect; Tank music, yelling and footsteps; Witch sobbing; doors being broken; car alarms; ledge hanging; third strike "on last legs" ([Replayable Co-op slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead.pdf)).
- A separate music Director builds per-player music client-side (Wikipedia).
- Limping when injured, wall-through outlines for teammates, and voice lines carry situational awareness without UI.
- The slides argue against artificial enforcement (invisible leashes, teleporting stragglers): "Players rebel against overtly heavy-handed punishments" - cooperation enforced by genre expectation and enemy design.

## Primitives to steal
- **Intensity Meter with Four-Phase Cycle.** Rule: one float per player (rises on damage, incapacitation, nearby deaths; decays unless engaged), team max drives Build Up / Sustain Peak 3-5 s / Peak Fade / Relax 30-45 s. Why: guarantees spiky pacing without raising difficulty. Not for competitive or fairness-critical modes, and needs a real downtime to feel earned.
- **Structured Unpredictability.** Designer defines many possible moments, a few occur: randomized mob interval 90-180 s, 75% from behind, boss deck {Tank, Witch, Nothing} without repeats. Why: low probability plus high drama is memorable and kills memorisation. Not when story beats must always land.
- **Role-Forcing Specials.** Each special infected exists to break one team habit (Hunter vs straggling, Smoker vs tight formation, Boomer vs trigger-happy). Why: forces cooperation without rules text. Not when the team count is one.
- **Designer-Placed, Director-Selected Loot.** Authors place candidate caches; the Director decides which exist. Why: authored placement quality plus run variety. Not for fully open-world loot.
- **Active Area Set Population.** Spawn and despawn enemies only around the team using a nav-mesh flow distance. Why: hundreds of enemies from few entities. Not in non-linear maps without a flow metric.
- **Fair Bot Proxies.** Bots with simulated senses and a trust list (no friendly fire, no Molotovs, teleport when unseen). Why: tune for four, support drop-in. Not for PvP.

## What the designers said
- Booth: constant combat is fatiguing and long inactivity is boring; unpredictable peaks and valleys, observed in Counter-Strike, drove the Director ([Booth AI slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf)).
- Booth: "Simple algorithms can generate compelling pacing schedules"; the intensity estimate is crude yet works (same slides).
- Booth on the pathogen concept: a mind-destroying, civilization-collapsing pathogen is "more horrifying" than magically animated corpses ([Wikipedia](https://en.wikipedia.org/wiki/Left_4_Dead)).

## Sources
Fetched and read: [Booth AI Systems slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf) (via pdftotext), [Booth Replayable Co-op slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead.pdf), [Wikipedia L4D](https://en.wikipedia.org/wiki/Left_4_Dead), [Wikipedia L4D2](https://en.wikipedia.org/wiki/Left_4_Dead_2). Failed (403/402): Valve developer wiki, TechRaptor, Fandom. Director tunables beyond the slides (damage values, special spawn intervals) not found, omitted.
