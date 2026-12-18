# Ultima VII: The Black Gate (1992, Origin Systems)
> Deep pass 2026-12-18. 8 pages fetched and read. Combat formulas, the reagent magic rules and the Digital Antiquarian essay were not reachable (404s, search budget exhausted); this file is strongest on world simulation and NPC schedules, weak on stats and combat numbers. (recall) = unverified memory. The HG101 page read covers Serpent Isle, so it is used only for engine continuity.

## Core loop and session shape
- Real-time, mouse-only, free (non-grid) movement over a multi-layered world; pauses only for inventory, menus and dialogue ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)). The world fills the whole DOS screen; containers ("gumps") show books, scrolls, spellbook, equipment; items are dragged and dropped.
- Start in Trinsic investigating murders and the Fellowship; destroy three Generators and stop a black moongate on the Isle of Avatar; highly nonlinear ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate), [Ultima Codex wiki](https://wiki.ultimacodex.com/wiki/Ultima_VII:_The_Black_Gate)).
- Up to eight characters in the party (AI-controlled); estimated 200+ hours; ~$1M budget; PC build ~20 MB ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Session shape: wander a living town, talk (keyword dialogue), pick up/use things, follow schedules to find people at the right hour, take stand-alone quests, return to the main thread.
- Forge of Virtue expansion: a separate quest playable any time; testing the three Principles (Truth, Love, Courage), forging the Black Sword; completion maximises stats ([Ultima Codex wiki](https://wiki.ultimacodex.com/wiki/Ultima_VII:_The_Black_Gate)).

## Abilities and player possibilities
- The core "verb" is generic object interaction: most objects can be moved, taken or used, including baking bread, forging weapons and playing instruments; players stack items to create stairs and reach areas ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Body sim: unfed characters suffer hunger and thirst and can die; gruesome scenes cause vomiting; heavy drinking causes visible nausea (same source).
- Combat verbs are thin: party members are AI-controlled with assignable behaviours (strong ones take the toughest foes, weak ones keep their distance); the Avatar can target manually; AI can switch weapons but makes self-defeating moves such as firing a triple crossbow into a crowd of allies ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Dialogue: mouse-selected trees; keywords appear only after the plot reveals them ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Stats/magic rules (STR/DEX/INT, reagent spells): not obtained in this pass. (recall: spells need reagents and a circle; do not encode.)

## Progression and balancing
- Progression is low-pressure; the draw is exploration and access, not a build ladder. The expansion's reward is max stats then doubled strength, i.e. a capstone gift, not a curve ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Performance and bugs hurt: Scorpia says the slow speed "added about a week to my playing time" and cites several serious bugs; monsters and chests respawn when you leave an area, enabling loot farming (GamePro) ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Series-level design: Ultima IV moved the series from hero-vs-villain to a virtue system (Eight Virtues from Truth, Love, Courage); Garriott wanted players to think about consequences, not to teach one lesson ([Wikipedia: Ultima series](https://en.wikipedia.org/wiki/Ultima_(series))).

## Story and quest design
- Antagonist is hidden behind a benign organisation: the Fellowship (inspired by Scientology; triangle medallion) is the Guardian's puppet, building a gateway ([Wikipedia: Ultima series](https://en.wikipedia.org/wiki/Ultima_(series)), [Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)). The Fellowship replaced the Virtues with its own belief system, throwing Britannia into disarray (series article).
- Garriott planned VII-IX as a trilogy: "a preplanned trilogy, and we had a definite idea of where we wanted to go" ([Wikipedia: Ultima series](https://en.wikipedia.org/wiki/Ultima_(series))).
- Social consequences are systemic: NPCs react to witnessed killings and theft; companions may leave, refuse to rejoin until redeemed, or revolt; the Guardian mocks criminal acts ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Emergent quest leads come from schedules: an NPC who visits a jailed brother each morning and evening leads the player from the tavern to the jail where a rescue quest might begin ([Ultima Codex](https://ultimacodex.com/2015/06/what-ultima-vi-can-teach-you-about-npcs/)).
- Dialogue changes with NPC state and place: the baker met at the pub invites you to his shop and gossips (same source).
- Parody/meta: the Generators take the shape of EA's logo, a jab at Origin's publisher; EA approved and "actually enjoyed the jab"; EA acquired Origin later in 1992 ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Serpent Isle (sequel) kept the engine and keyword dialogue but was more linear and locked parts of the world; cut content after an EA deadline ([HG101](https://www.hardcoregaming101.net/ultima-vii/)).

## Enemy and opponent intelligence
- Combat opposition is basic (real-time melee/ranged against AI party); the system's intelligence budget went into non-combat NPC behaviour.
- Schedule AI (`SCHEDULE.DAT`): 256 NPCs in Black Gate and Serpent Isle; each NPC has at least one and at most eight schedule entries; the Avatar has none. Each entry is 4 bytes: schedule type (5 bits) + match time (3 bits), then X, Y within a SuperChunk and the SuperChunk number ([Ultima Codex wiki](https://www.wiki.ultimacodex.com/wiki/Ultima_VII_internal_formats_%E2%80%93_SCHEDULE.DAT)).
- Eight time slots every 3 hours (0, 3, 6, 9 AM and PM). 32 activity types, including Combat, Horizontal/Vertical Pace, Talk, Dance, Eat, Farm, Tend Shop, Miner, Hound, Stand, Loiter, Wander, Blacksmith, Sleep, Wait, Major Sit, Graze, Bake, Sew, Shy, Lab, Thief, Waiter, Special, Kid Games, Eat at Inn, Duel, Preach, Patrol, Desk Work, Follow Avatar (same source).
- Tone result: NPCs settle into the pub between monster slaying and loudly describe their food and drink, then return to work; the baker makes goods from raw materials ([RPS via Ultima Codex](https://ultimacodex.com/2016/01/rock-paper-shotgun-the-joy-of-npc-schedules)).
- Weakness: Ultima VI's guards were as generic as Skyrim's; the approach was not uniform ([Ultima Codex](https://ultimacodex.com/2015/06/what-ultima-vi-can-teach-you-about-npcs/)).

## Feel
- Mouse-driven everything; keyboard is "very difficult"; Iolo urges a player without a mouse to buy one ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate), [Ultima Codex wiki](https://wiki.ultimacodex.com/wiki/Ultima_VII:_The_Black_Gate)).
- Drag-and-drop replaced "move/drop" verbs; gumps are direct-manipulation windows.
- 256-colour VGA; first digitised voice in the series (the Guardian, Bill Johnson); custom DOS extender "Voodoo" (incompatible with Windows 95 protected-mode memory managers) ([Ultima Codex wiki](https://wiki.ultimacodex.com/wiki/Ultima_VII:_The_Black_Gate), [Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Readability faults: slow engine, uncontrolled AI friends, no guided combat feedback (reception section).

## Primitives to steal
1. **Time-slot NPC schedule table.** Rule: 8 time slots (every 3 h), up to 8 entries per NPC, each = (activity enum, position); the NPC walks to the slot position at match time. Why: tiny data (4 bytes an entry) that makes towns feel inhabited, creates findability puzzles and emergent quest leads. Not when: NPCs must be instantly reachable (bad for time-pressed quests) or the player has no clock.
2. **State-conditional dialogue.** The same NPC's lines depend on where and when the player meets them (pub vs shop). Why: reuses schedules for variety at near-zero authoring cost.
3. **Generic object verbs ("move / take / use any object").** Why: crafting, stairs-from-crates and puzzle solving emerge without bespoke code. Not when: you cannot afford the edge-case QA (Spector notes sim-heavy design relies on simulation rather than scripting).
4. **Witnessed-crime reaction.** NPCs react to theft/killings they see; companions leave until redeemed. Why: consequence without a karma bar. Not when: single-player casual loops where reload is cheaper.
5. **Assignable party AI behaviours.** Set role per companion (front/back), leave to AI; manual only for the lead. Why: scales party size to 8 without micromanagement. Not when: AI self-harm (friendly fire) is not filtered.
6. **Hidden-hand antagonist.** A benign institution that is the villain's puppet; reveal through investigation, not cutscene. Why: stretches mystery through play. Not when: players quit before the reveal.

## What the designers said
- Garriott said VII-IX were a pre-planned trilogy with a definite idea of where they were headed; the first time he planned ahead ([Wikipedia: Ultima series](https://en.wikipedia.org/wiki/Ultima_(series))).
- Garriott called VII "the most masterfully executed" of the series and, with IV, his favourite ([Wikipedia](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate)).
- Spector (Origin colleague, led Serpent Isle): prefers "a single path through a game but giving them a variety of tools"; sim-heavy games like Underworld "don't rely as much on scripting... as on simulation" ([Ultima Codex interview](https://ultimacodex.com/2013/10/the-rpg-codex-interviews-warren-spector/)).

## Sources
Read: [Wikipedia: Ultima VII](https://en.wikipedia.org/wiki/Ultima_VII:_The_Black_Gate), [Wikipedia: Ultima series](https://en.wikipedia.org/wiki/Ultima_(series)), [Ultima Codex wiki: Ultima VII](https://wiki.ultimacodex.com/wiki/Ultima_VII:_The_Black_Gate), [Ultima Codex wiki: SCHEDULE.DAT](https://www.wiki.ultimacodex.com/wiki/Ultima_VII_internal_formats_%E2%80%93_SCHEDULE.DAT), [Ultima Codex: NPC lessons](https://ultimacodex.com/2015/06/what-ultima-vi-can-teach-you-about-npcs/), [RPS via Ultima Codex](https://ultimacodex.com/2016/01/rock-paper-shotgun-the-joy-of-npc-schedules), [Spector interview](https://ultimacodex.com/2013/10/the-rpg-codex-interviews-warren-spector/), [HG101 (Serpent Isle)](https://www.hardcoregaming101.net/ultima-vii/).
