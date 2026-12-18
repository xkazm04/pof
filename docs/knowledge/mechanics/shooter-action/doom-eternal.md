# Doom Eternal (2020, id Software)
> Deep pass 2026-12-18. The full GDC talks are members-only and fandom/doomwiki blocked fetches, so exact drop tables and fuel costs could not be verified; those are marked (recall).

## Core loop and session shape
- Arena combat: damage enemies until they stagger, glory kill for health, chainsaw for ammo, flame belch for armor; "as long as there are demons on the battlefield you have the resources you need" ([GameDeveloper](https://www.gamedeveloper.com/design/the-aggressive-resource-management-of-i-doom-eternal-i-)). Ammo and charges for BFG and Crucible come only from combat arenas ([Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal)).
- 13 missions, each with a meter of remaining encounters; optional Secret Encounters and harder Slayer Gates; the Fortress of Doom hub is upgraded with Sentinel Batteries ([Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal)).
- Arenas alternate with platforming and traversal (swing bars, portals, jump pads) to pace levels and add verticality; reviewers split on whether the platforming helps ([Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal), [GameDeveloper](https://www.gamedeveloper.com/design/the-dark-souls-design-of-doom-eternal)).

## Abilities and player possibilities
- Movement: double jump, wall climb, dash in any direction; the meathook was reversed to pull the player toward enemies ([Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal)).
- Resource verbs: glory kill (health), chainsaw (ammo), flame belch (armor), Blood Punch (a stronger melee that breaks armor, recharged by glory kills) ([GameDeveloper](https://www.gamedeveloper.com/design/the-aggressive-resource-management-of-i-doom-eternal-i-), [Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal)).
- Build space: weapon mods and upgrade points, Runes, Sentinel Crystals, Praetor Suit points raising max health/armor/ammo ([Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal)). A "half a dozen weapons" juggling is the real build: choose by enemy weak point ([PC Gamer](https://www.pcgamer.com/doom-eternal-review/)).
- Why swap: 2016 telemetry showed many players relied almost entirely on the Super Shotgun; Eternal cut ammo capacity, reworked mods and added per-enemy weaknesses to force rotation ([Wikipedia 2016](https://en.wikipedia.org/wiki/Doom_(2016_video_game))).
- Mastery ceiling: speed chess; "when you're bored, you're not thinking" (Martin, [GameDeveloper](https://www.gamedeveloper.com/design/the-aggressive-resource-management-of-i-doom-eternal-i-)). Reviewers called it "distilled panic rather than empowerment" ([PC Gamer](https://www.pcgamer.com/doom-eternal-review/)).

## Progression and balancing
- Five difficulty levels; higher ones make enemies attack more often and hit significantly harder. Ultra-Nightmare and Extra Lives modes make death permanent when lives run out. After repeated deaths in one encounter, players may respawn with Sentinel Armor that greatly reduces damage ([Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal)).
- Martin framed difficulty as martial-arts belts, white to black; content cadence target: roughly a new gun every five minutes in a skill-based game ([Q&A](https://www.gamedeveloper.com/design/q-a-evolving-the-combat-design-of-id-software-s-i-doom-eternal-i-)).
- Fewer map pickups than 2016; the arena supplies resources; one reviewer found "six or seven layers of unnecessary progression" ([PC Gamer](https://www.pcgamer.com/doom-eternal-review/)). On higher difficulties demons can kill you as fast as you kill fodder ([Dark Souls article](https://www.gamedeveloper.com/design/the-dark-souls-design-of-doom-eternal)).
- Drop amounts, stagger thresholds and chainsaw fuel costs (recall: fodder 1 fuel, mid 2, heavy 3; stagger around a fraction of health) were not verifiable.

## Story and quest design
- Linear missions with a hub; Slayer defeats three Hell Priests then the Khan Maykr; twist that the Slayer is the original Doomguy. Lore codex and heavy cutscene lore drew criticism for "high-fantasy cosmology" replacing dark humor ([Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal), [PC Gamer](https://www.pcgamer.com/doom-eternal-review/)).
- Missions scope widened from 2016's Mars-and-Hell hallway/arena set to varied spectacle (fighting on a mech's spear, inside a slain titan) ([Q&A](https://www.gamedeveloper.com/design/q-a-evolving-the-combat-design-of-id-software-s-i-doom-eternal-i-)).
- Optional challenge content (Slayer Gates, Master Levels remixing missions) gives mastery players a quest layer without gating story ([Wikipedia](https://en.wikipedia.org/wiki/Doom_Eternal)).

## Enemy and opponent intelligence
- Weak-point puzzle roster: Cacodemon weak to grenade then glory kill; Arachnotron tail fires an explosive barrage unless destroyed; Marauder counters every attack with a shield and only takes damage after a precisely timed counter-shot ([Dark Souls article](https://www.gamedeveloper.com/design/the-dark-souls-design-of-doom-eternal), [PC Gamer](https://www.pcgamer.com/doom-eternal-review/)).
- Target priority: fodder gives resources, grunts (imps, soldiers) are distractions, heavy demons are the threat and require the right weapon's ammo ([Dark Souls article](https://www.gamedeveloper.com/design/the-dark-souls-design-of-doom-eternal)).
- Anti-camping AI: if you peek-a-boo, the Arachnotron moves in; the Carcass spawns shields that block glory kills and punishes rocket use near it ([GameDeveloper](https://www.gamedeveloper.com/design/the-aggressive-resource-management-of-i-doom-eternal-i-)).
- Responsiveness tuning: because dash and meathook made the player too fast, fireball windups were roughly 2x faster and the Mancubus area blast near-instant, keeping telegraphs but cutting windup ([Q&A](https://www.gamedeveloper.com/design/q-a-evolving-the-combat-design-of-id-software-s-i-doom-eternal-i-)).
- Weakness: spawn and pickup tells are less clear than in 2016 ([Dark Souls article](https://www.gamedeveloper.com/design/the-dark-souls-design-of-doom-eternal)).

## Feel
- Dash, double-jump and meathook make the player so mobile that levels and arenas had to grow ("the racecar is better, the track has to get better", Martin) ([Q&A](https://www.gamedeveloper.com/design/q-a-evolving-the-combat-design-of-id-software-s-i-doom-eternal-i-)).
- No reload, no regen, no cover (2016 philosophy, [GDC Vault](https://gdcvault.com/play/1024940/Embracing-Push-Forward-Combat-in)); stagger/glory kill provide short invulnerability while animating (recall).
- Readability issues: reviewers cite "cheap deaths from getting stuck on geometry" ([PC Gamer](https://www.pcgamer.com/doom-eternal-review/)).
- Accessibility was tested with colorblind players at the studio ([Q&A](https://www.gamedeveloper.com/design/q-a-evolving-the-combat-design-of-id-software-s-i-doom-eternal-i-)).

## Primitives to steal
- **Resource-from-violence triad**: each resource has its own risky verb (health: stagger+melee, ammo: chainsaw, armor: flame). Why: the player is the pickup, so aggression is the only stable strategy. Not for: stealth or slow tactical games.
- **Weak-point puzzle roster**: each heavy enemy has one tool answer that also feeds the loop (grenade on Cacodemon). Why: variety without new weapons. Not for: when players must freely choose a favorite weapon.
- **Anti-camping pressure**: AI reacts to hiding (Arachnotron moves in). Why: protects the push-forward rule.
- **Hard counter bait (Marauder)**: one enemy that nullifies the default playstyle and demands a different one; cap at one or two per encounter. Not for: early game.
- **Track grows with the car**: when you add mobility, scale arena size and speed up enemy windups together (about 2x on fireballs here).
- **Rescue assist after repeated deaths**: temporary damage reduction offered, not forced.

## What the designers said
- Martin: the aggression rule is the solution to the problems of resource design; "the guns are the tool and the AI is the problem" ([GameDeveloper](https://www.gamedeveloper.com/design/the-aggressive-resource-management-of-i-doom-eternal-i-)).
- Martin: early builds had nothing to master, closer to a simple puzzle; frustration is part of mastery, the answer to a blocked shot is a better jump shot ([Q&A](https://www.gamedeveloper.com/design/q-a-evolving-the-combat-design-of-id-software-s-i-doom-eternal-i-)).
- Loudy and Campbell (2016 talk): push-forward combat puts the onus on the player to take what they need from enemies instead of regenerating ([GDC Vault](https://gdcvault.com/play/1024940/Embracing-Push-Forward-Combat-in), summary only).

## Sources
Read: [Wikipedia Eternal](https://en.wikipedia.org/wiki/Doom_Eternal); [Wikipedia 2016](https://en.wikipedia.org/wiki/Doom_(2016_video_game)); [Aggressive resource management](https://www.gamedeveloper.com/design/the-aggressive-resource-management-of-i-doom-eternal-i-); [Dark Souls design](https://www.gamedeveloper.com/design/the-dark-souls-design-of-doom-eternal); [Martin Q&A](https://www.gamedeveloper.com/design/q-a-evolving-the-combat-design-of-id-software-s-i-doom-eternal-i-); [GDC Vault page](https://gdcvault.com/play/1024940/Embracing-Push-Forward-Combat-in); [PC Gamer review](https://www.pcgamer.com/doom-eternal-review/). Blocked: doomwiki, fandom, Polygon, Eurogamer.
