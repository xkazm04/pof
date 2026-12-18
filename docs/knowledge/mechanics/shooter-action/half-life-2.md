# Half-Life 2 (2004, Valve)
> Deep pass 2026-12-18. Numbers marked "SDK" come from the Source SDK 2013 code (Episodic-era; values may differ from the 2004 release). (recall) = unverified.

## Core loop and session shape
- A mix of combat, exploration, jumping, puzzles and scripted story sequences, in a linear route through City 17, Ravenholm, the coast, Nova Prospekt and the Citadel; ~13 hours with the player never losing control ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2), [BFI](https://www.bfi.org.uk/features/half-life-2-20-years-valve-shooter)).
- Development: began June 1999, ~5 years, ~$40M, team of 82; about three hours of gameplay produced per month ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2)).
- Rhythm is varied by verb set per chapter: on-foot combat, airboat, dune buggy (vehicle sections), Ravenholm horror with saw-blade physics, bugbait antlion command late (recall for chapter order beyond the list in Wikipedia).

## Abilities and player possibilities
- Weapons: pistol, SMG, shotgun, Combine pulse rifle, plus crowbar, grenades, RPG, crossbow, magnum (recall); bugbait lets you call antlions as allies ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2)).
- Gravity gun is the signature verb: pull objects, punt them at enemies, hold as shield, catch and return enemy grenades, build routes ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2), [BFI](https://www.bfi.org.uk/features/half-life-2-20-years-valve-shooter)). SDK numbers ([weapon_physcannon.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/hl2/weapon_physcannon.cpp)): punt/hold range 250, pull search up to 1000, pull force 4000, punt force 1500, throw force 1000, objects over 250 mass slow your carry speed; standard punts affect only headcrabs and antlions among NPCs.
- Super-charged (Citadel) mode: range 850 (search 3400), pull force 8000, and live NPCs become grabbable ragdolls; upgrade sequence ~6 s ([same file](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/hl2/weapon_physcannon.cpp)). The tool escalates rather than adding new tools.
- Mastery: environmental kills with props (saws, barrels, radiators), headshots with a head multiplier of 2 (SDK, `sk_npc_head`, [ai_basenpc.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/ai_basenpc.cpp)).

## Progression and balancing
- No XP or build; progression is arsenal and tool introduction per chapter, with the gravity-gun power-up as the late escalation ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2)).
- Skill levels are set in cfg values (skill 1-3); in the SDK the Combine soldier changes behavior on Hard only: grenade throws from cover and a shorter launcher cooldown (2-5 s instead of 6 s) ([npc_combine.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/hl2/npc_combine.cpp)). Health values per NPC were not retrievable (cfg path 404).
- Damage feedback thresholds: any damage = light, >20 = heavy; damage totalling >30% max health inside 1 s sets a repeated-damage flag that interrupts schedules ([ai_basenpc.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/ai_basenpc.cpp)).
- Pacing correction came from playtest and showreels: after a 2002 reel Newell found the Kleiner scene too long, so drama was cut to support interactivity ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2)).

## Story and quest design
- Storytelling through play: exposition and set pieces happen while you keep movement and camera; the opening close-up positions you as participant; Alyx's lines feel addressed to the player ([BFI](https://www.bfi.org.uk/features/half-life-2-20-years-valve-shooter)).
- Four-act spine (arrival and lab, resistance base/Ravenholm/buggy, Nova Prospekt, Citadel after a week skip) ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2)). Writer Laidlaw used family relationships as the "basic dramatic unit everyone understands" and ruled that character drama must support gameplay.
- Companions: Episode One's Alyx was built as "personality code" not AI code: avoids repeating lines, comments on what you manipulate, gives hint of next objective, offers "hero moments" where the player beats a threat alone while she watches, uses a flashlight to help spot enemies and takes cover positions ([Wikipedia Episode One](https://en.wikipedia.org/wiki/Half-Life_2:_Episode_One)). Dialogue was reduced at times so she would not be intrusive.
- No choices or branches; consequence is world state (the city visibly damaged in Episode One).

## Enemy and opponent intelligence
- Squad system (SDK [ai_squad.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/ai_squad.cpp)): leader = first non-silent member; shared enemy memory (a newly seen enemy goes to members with no enemy, or those who have not seen theirs for 3 s; last-known position shared with all); strategy slots gate who attacks, so only a limited number press at once.
- Combine slots in order (SDK [npc_combine.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/hl2/npc_combine.cpp)): attack 1-2, grenade 1-2 (one thrower at a time), attack occluder (shoot cover), overwatch, special (elite ball), investigate sound. Non-leader decision: throw grenade if slot, else after 3 s take an attack slot with 60% establish line of fire / 40% press attack, else take cover.
- Grenade rules: throw speed 650 u/s, fuse 3.5 s, range 128-1024, no throw if a squadmate is within 250 of the impact, 6 s cooldown after a throw; flushing grenade at a hidden enemy if last seen within 3 s and within 256 of the last seen spot. Elites fire combine balls instead (squad-wide 10 s cooldown).
- Flank callout when the path exceeds 240 units; assault runs to the last known position; soldiers close within 192 when you hold the super gravity gun; 50% chance to crouch rather than run on light damage (SDK).
- Barks make the logic readable: alert, "man down", "last of squad", "lost enemy" (long form after 10 s), assault line within 2000 units with ~1/3 chance, announce at most once per 3 s (SDK).
- Sleepers wake if the player enters their wake radius or a friend takes damage nearby (SDK ai_basenpc.cpp).

## Feel
- Havok physics integrated so the world responds: props as weapons, shields and puzzle pieces; objects are interactive, not stage ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2), [BFI](https://www.bfi.org.uk/features/half-life-2-20-years-valve-shooter)).
- Facial animation based on Ekman's facial-expression research keeps NPCs expressive in-game, not just in cutscenes ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2)).
- Continuous first person with no loading-screen camera cuts supports immersion; hold distance and weight scaling make props feel heavy (SDK: carry speed drops with mass).

## Primitives to steal
- **One tool, escalating**: single physics verb with a power-up that changes rules (range 250 to 850, living NPCs become ragdolls). Why: depth from one input. Not for: games where physics cost or determinism is tight.
- **Squad slot economy**: N attack slots, 1 grenade slot, 1 overwatch; others take cover. Why: pressure feels coordinated and legible, never a pile-on. Not for: swarm games where mass is the point.
- **Flush-and-flank loop**: grenade throw at last-seen position within 3 s, flank path callout over 240 units, 3 s delay before others commit. Why: breaks camping.
- **Bark-the-plan**: every state change has a short line. Why: players read intelligence from audio (cooldowns of ~3 s avoid spam). Not for: stealth games that need silence.
- **Companion personality rules**: don't repeat, comment on the player's manipulations, give hero moments, shut up sometimes.
- **Story as player-controlled space**: no cutscene takes the camera; exposition lines are triggered by proximity.

## What the designers said
- Walker (Valve): Half-Life games exist to tackle a significant problem or technology, so a sequel without a technical leap would feel contradictory ([BFI](https://www.bfi.org.uk/features/half-life-2-20-years-valve-shooter)).
- Laidlaw: the family unit is the basic dramatic unit everyone understands ([Wikipedia](https://en.wikipedia.org/wiki/Half-Life_2)).
- Walker in Episode One commentary: the irony is that the player spends most of Half-Life 2 alone ([Wikipedia Episode One](https://en.wikipedia.org/wiki/Half-Life_2:_Episode_One)).

## Sources
Read: [Wikipedia HL2](https://en.wikipedia.org/wiki/Half-Life_2); [Wikipedia Episode One](https://en.wikipedia.org/wiki/Half-Life_2:_Episode_One); [BFI](https://www.bfi.org.uk/features/half-life-2-20-years-valve-shooter); SDK files [weapon_physcannon.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/hl2/weapon_physcannon.cpp), [npc_combine.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/hl2/npc_combine.cpp), [ai_squad.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/ai_squad.cpp), [ai_basenpc.cpp](https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/server/ai_basenpc.cpp). Blocked: Valve Developer Community (403); GamesRadar returned no body text.
