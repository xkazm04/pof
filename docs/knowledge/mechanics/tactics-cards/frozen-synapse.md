# Frozen Synapse (2011, Mode 7 Games)

Depth note: web search ran out; the Designer Notes interview page held no transcript, so designer reasoning comes mainly from the Game Developer postmortem.

## Core loop and session shape
- Simultaneous turn-based tactics: plan each soldier (waypoints, facing, stance, speed, default reaction), simulate, press Prime; all plans then play out together over about 5 seconds ([WP](https://en.wikipedia.org/wiki/Frozen_Synapse), [Steam](https://store.steampowered.com/app/98200/Frozen_Synapse/)).
- No planning time limit; players can review past turns and preview the current one (WP).
- Maps pseudo-random with walls, cover, starts; 55-mission campaign, 5 multiplayer modes, skirmish generator (Steam). Multiplayer is asynchronous 1v1 with recorded games ([WP](https://en.wikipedia.org/wiki/Frozen_Synapse)).
- Visibility modes: Light shows all; Dark hides enemies outside line of sight, showing last-known positions and time since seen (WP).

## Abilities and player possibilities
- Squad of armed soldiers; verbs are move path, facing, stance, speed, and an auto-reaction when an enemy is spotted (WP). Frozen Synapse Red adds a Riot Shield unit, co-op, and mutators ([WP](https://en.wikipedia.org/wiki/Frozen_Synapse)).
- Units fire automatically; the central mechanic is "time-to-aim", so whoever spots the other first usually wins ([GD postmortem](https://gamedeveloper.com/audio/postmortem-mode-7-games-i-frozen-synapse-i-)).
- Combat is deterministic from weapon strength, stance, and poise (WP). Build space is route and timing, not loadout.
- Sequel adds unit types (pistol, SMG, knife, flamethrower), persistent smoke/gas, turrets, and a 10-second "one turn match" ([WP FS2](https://en.wikipedia.org/wiki/Frozen_Synapse_2)).

## Progression and balancing
- Little character progression; difficulty comes from scenarios and opponent skill. Multiplayer rankings were counterproductive: they discouraged strong players, who feared losing status (GD postmortem).
- Tight mechanics left little room to add requested features after launch (GD postmortem).
- Budget about 140,000 pounds, 600,000 lines of code, 3 in-house developers, over 300,000 sales in year one, paid beta raised about $135,000 (GD postmortem). Humble Bundle in 2011 grossed over $1 million (WP).
- Beta was about 95% complete in multiplayer and fun on its own before art finished (GD postmortem).

## Story and quest design
- Linear campaign with varied environments styled after DOS shareware puzzle games; the single-player AI had to be "fun" before levels were built around it (GD postmortem).
- Mission types: eliminate, hostage protect, escort (WP). An ending patch was added after the Mass Effect 3 controversy (WP).
- Early single-player design started too early and hit dead ends; randomized "loss tracks" and base building were over-complicated (GD postmortem).
- Sequel layers a procedural city strategy mode that spawns skirmishes; critics found it possibly too scripted ([WP FS2](https://en.wikipedia.org/wiki/Frozen_Synapse_2)).

## Enemy and opponent intelligence
- Core challenge is predicting a human's simultaneous plan; Counter-Strike inspired the prediction focus (GD postmortem).
- Players can test their plan against the opponent's possible moves, which makes them feel they should have predicted everything (GD postmortem).
- Sequel reviewers called the AI predictable but still challenging ([WP FS2](https://en.wikipedia.org/wiki/Frozen_Synapse_2)). AI internals: not retrieved.

## Feel
- Color-coded top-down view with 3D walls was the turning point for readability and cost (GD postmortem).
- Deaths are instant; intense and "incredibly unforgiving" (GD postmortem).
- First level was counter-intuitive; judges at PAX 10 cited the early game; a patch reworked it (GD postmortem).
- Soundtrack widely praised (WP).

## Primitives to steal
1. **Plan-then-simulate preview** - show deterministic outcome of your own plan so decisions are informed. Risk: teaches too much and induces perfect-decision pressure; not for short onboarding.
2. **Simultaneous resolution** - both sides commit, then play together (about 5 s ticks); removes waiting and makes reading the opponent the skill.
3. **Auto-fire with time-to-aim** - skill is positioning and timing, not aiming; works with deterministic combat.
4. **Fog with last-known markers** - enemy positions persist with age stamps, giving partial information without frustration.
5. **Programmer-art-first prototyping** - lock mechanics before art; the team did this and the beta was fun at 80% graphics.

## What the designers said
- Ian Hardingham: his motivation was to make a game with "interesting decisions the whole time" ([GD postmortem](https://gamedeveloper.com/audio/postmortem-mode-7-games-i-frozen-synapse-i-)).
- Paul Taylor: the team made a tense and exciting game, but one that is incredibly unforgiving (same).

## Sources
- [GD postmortem by Paul Taylor](https://gamedeveloper.com/audio/postmortem-mode-7-games-i-frozen-synapse-i-)
- [Wikipedia: Frozen Synapse](https://en.wikipedia.org/wiki/Frozen_Synapse)
- [Wikipedia: Frozen Synapse 2](https://en.wikipedia.org/wiki/Frozen_Synapse_2)
- [Steam page](https://store.steampowered.com/app/98200/Frozen_Synapse/)
- [Designer Notes #92 listing (no transcript)](https://www.designer-notes.com/designer-notes-92-paul-kilduff-taylor/)
