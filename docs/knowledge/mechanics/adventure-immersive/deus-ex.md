# Deus Ex (2000, Ion Storm Austin)

## Core loop and session shape
- Hub-style levels (Liberty Island, New York, Hong Kong, Paris...): read the briefing, scout, pick an approach, resolve objectives, carry state forward. Liberty Island was the vertical slice that carried "all the systems" ([Wikipedia: Development of Deus Ex](https://en.wikipedia.org/wiki/Development_of_Deus_Ex)).
- Design commandments from the team: "Problems, not puzzles" ("an obstacle course, not a jigsaw puzzle"), "every problem should have multiple solutions", "no forced failure", "players do the cool stuff; NPCs watch" ([Game Developer: Spector and D&D](https://www.gamedeveloper.com/design/warren-spector-traces-i-deus-ex-i-s-development-back-to-a-game-of-d-d), [Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)).
- Level rules from the postmortem: maps need loops and multiple entrances ("tunnels that go direct from A to B are bad"), no dead ends unless tactically significant, always show the goal before players reach it ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)). Spector: 3D maps "can't be laid out on graph paper" - players should look up and down constantly ([Game Developer](https://www.gamedeveloper.com/design/warren-spector-traces-i-deus-ex-i-s-development-back-to-a-game-of-d-d)).

## Abilities and player possibilities
- Eleven skills: computers, electronics, environment, lockpicking, medicine, swimming and five weapon proficiencies ([Wikipedia](https://en.wikipedia.org/wiki/Deus_Ex_(video_game))). Skills resolve deterministically with no die rolls, so odds are known ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)). Spector: "a role, not rolling dice".
- Skill levels are Untrained/Trained/Advanced/Master with rising point costs (recall); skill points come from quests, reassignment only at character creation ([Wikipedia](https://en.wikipedia.org/wiki/Deus_Ex_(video_game))).
- Augmentations: one per body area, installed permanently, each upgradable up to 4 times with canisters; Denton starts with 3 (infolink, light, hostile-ID tool) ([Wikipedia](https://en.wikipedia.org/wiki/Deus_Ex_(video_game))). Choice per slot is exclusive (pick A or B, recall).
- Augs cost energy per use, restored by biocells. This was added after negative demo feedback and gave designers a new reward item (energy replenishers) ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-), [Wikipedia](https://en.wikipedia.org/wiki/Development_of_Deus_Ex)).
- Limits were deliberate: capping augs encourages variety between players ([Wikipedia](https://en.wikipedia.org/wiki/Development_of_Deus_Ex)). Example: a Jump aug at Tech Level 3 opens otherwise inaccessible paths ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)).
- Lethal vs non-lethal, hacking, lockpicks/multitools as consumables (recall). Universal ammo per weapon class drains guns, nudging players to non-combat solutions (critic's view reported in search summary; recall).

## Progression and balancing
- Fix for the "dry and rather dull" deterministic skill prototype: "consumable resources and time passage, all tied to skill level" (lockpicks, multitools, hack time) - tension without dice ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)).
- Reward rule: "Have you patted your player on the back today?" with rewards growing more impressive; planned skill-point awards, aug upgrades and weapon/tool availability timelines ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)).
- Skill points come from objectives and exploration, not kills (recall; Wikipedia confirms quests only). Difficulty: Easy, Medium, Hard, Realistic ([Wikipedia](https://en.wikipedia.org/wiki/Deus_Ex_(video_game))).
- Health is split across body parts, healed by items or stations ([Wikipedia](https://en.wikipedia.org/wiki/Deus_Ex_(video_game))); no numbers retrieved.
- Honest caveat: the postmortem says the multi-route goal was only partly met - routes were often brute-forced as separate skill, action and conversation paths, "not what we originally intended".

## Story and quest design
- Missions with 2-3 resolution styles: stealth, hacking, armed assault, or a mix; conversation options shape exchanges and some events ([Wikipedia](https://en.wikipedia.org/wiki/Development_of_Deus_Ex)). Norden: the aim was "real choices... not just A-B conversation trees"; in a 1999 review "everybody would respond to everything" ([oral history](https://gamedeveloper.com/design/developing-i-deus-ex-i-an-oral-history)).
- Three endings are late-game choices independent of earlier decisions (Tong: destroy base; Everett: Illuminati; Helios: merge). Smith: this avoided "trapping" players on choices they did not understand ([Wikipedia](https://en.wikipedia.org/wiki/Deus_Ex_(video_game))).
- Scale: 25+ missions written then reduced; 200+ characters; about 150,000 lines of voiced dialogue ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-), [Wikipedia](https://en.wikipedia.org/wiki/Development_of_Deus_Ex)). Characters who could die required late-added scenes to cover survivors.
- Spector: "no bosses to kill; it was about deciding how the world should be" ([Game Developer](https://www.gamedeveloper.com/design/warren-spector-traces-i-deus-ex-i-s-development-back-to-a-game-of-d-d)).

## Enemy and opponent intelligence
- Built on Unreal Tournament AI; Scott Martin added patrols, idling and sitting. Early detection was so sharp it was made more forgiving ([Wikipedia](https://en.wikipedia.org/wiki/Development_of_Deus_Ex)).
- AI was "the big risk" prototyped too late, tweaked until the last day; result: "a hint of what human AI could be" but erratic ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)).
- Alarms, cameras, turrets and robots as environmental threats (recall). Lesson: prototype AI against the verbs players will use on it before building content.

## Feel
- First-person with RPG layers faked on a shooter engine ("faking a lot of stuff" - Spector). Lip-sync via low-res FFT onto 8 phoneme poses with a 2-bone face ([oral history](https://gamedeveloper.com/design/developing-i-deus-ex-i-an-oral-history)).
- Aim bloom tied to skill level, shaky weapons at low skill (recall). Voice acting "cheesy but works" (Brandon, oral history). Reactive world (NPCs comment on what you did) sells the sim.

## Primitives to steal
- **Obstacle course, not jigsaw**: every gate has >=3 keys tied to different build axes (skill, aug, item, social). Why: replay and identity. Not when the budget allows one route; verify each route is actually distinct, not a reskinned lock.
- **Deterministic skill with consumable friction**: no dice; thresholds plus consumable cost/time (picks, multitools). Why: legible odds, still tense. Avoid in fast action games where consumables stall flow.
- **Energy-metered powers**: every aug use drains a shared pool refilled by found cells; pool is a reward lever. Why: tactical choice plus a new reward item. Avoid if refills are so common the power is free.
- **Exclusive slot choice**: one aug per body area, permanent, upgradable x4. Why: identity through scarcity. Avoid when playtests show a dominant pick.
- **Decoupled endings**: final choice independent of past flags. Why: no trap, cheap to author. Avoid if consequence-carryover is the point of the game.
- **Proto-mission vetting**: bare-bones playable missions to test systems before art. Why: cut content on playable evidence ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)).

## What the designers said
- Spector: "Players do the cool stuff; NPCs watch the players do the cool stuff" ([Game Developer](https://www.gamedeveloper.com/design/warren-spector-traces-i-deus-ex-i-s-development-back-to-a-game-of-d-d)).
- Spector: the game's systems "didn't work as well in reality as I thought they would on paper" (same source).
- Postmortem lesson: "there can only be one boss for a project" after two competing design teams were merged under Harvey Smith ([Postmortem](https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-)).

## Sources
- https://www.gamedeveloper.com/design/postmortem-ion-storm-s-i-deus-ex-i-
- https://gamedeveloper.com/design/developing-i-deus-ex-i-an-oral-history
- https://en.wikipedia.org/wiki/Deus_Ex_(video_game)
- https://en.wikipedia.org/wiki/Development_of_Deus_Ex
- https://www.gamedeveloper.com/design/warren-spector-traces-i-deus-ex-i-s-development-back-to-a-game-of-d-d
- Fetched but unusable: GDC Vault 1024338 (login wall), PC Gamer pages (truncated), Fandom (402).
