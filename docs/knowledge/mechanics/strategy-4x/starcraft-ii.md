# StarCraft II (2010-2015, Blizzard Entertainment)

## Core loop and session shape
- Same economy/army loop as StarCraft with a three-part release: Wings of Liberty (Terran, July 27, 2010), Heart of the Swarm (Zerg, March 12, 2013), Legacy of the Void (Protoss, Nov 10, 2015) [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty), [HotS](https://en.wikipedia.org/wiki/StarCraft_II:_Heart_of_the_Swarm), [LotV](https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void).
- Development began 2003, announced May 2007 in Seoul; focus on multiplayer: Battle.net rework, ranked ladder, skill matchmaking, replays [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).
- Sales: about 3 million in the first month, fastest-selling RTS then; Metacritic 93 (WoL), 86 (HotS), 88 (LotV) [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty), [HotS](https://en.wikipedia.org/wiki/StarCraft_II:_Heart_of_the_Swarm), [LotV](https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void).
- Games can run up to an hour at the extreme [AlphaStar blog](https://deepmind.google/discover/blog/alphastar-mastering-the-real-time-strategy-game-starcraft-ii/).
- Free-to-play announced BlizzCon 2017; editor with mod support and Arcade for custom maps (50 MB, max 10 files) [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).

## Abilities and player possibilities
- Roughly the same unit count as the original but more abilities: Zealot Charge, short teleports, terrain traversal; Warp Gate lets Protoss warp units into pylon fields [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).
- HotS multiplayer: Widow Mine replaced Shredder; Hellion transforms into Hellbat; Reaper loses Tech Lab requirement; Oracle (Pulsar Beam drains mining), Tempest (long range, bonus vs Massive), Mothership Core (Photon Overcharge, Mass Recall, Time Warp); Zerg Viper (Blinding Cloud cuts range to 1, Abduct, Consume), Swarm Host spawns free Locusts [HotS](https://en.wikipedia.org/wiki/StarCraft_II:_Heart_of_the_Swarm).
- LotV: Adept, Disruptor, Cyclone, Liberator, Ravager added; Battlecruiser teleport; Chrono Boost can hit multiple structures; Warp Prism extends pickup range; Queens give 3 extra larvae per Hatchery (down from 4) [LotV](https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void).
- Co-op: choose an iconic commander and play missions with a partner; Archon Mode and Allied Commanders announced Nov 2014 [LotV](https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void).
- Mastery ceiling: pro APM averages around 390 (MaNa) to 678 (TLO, inflated by hotkey spam) [AlphaStar blog](https://deepmind.google/discover/blog/alphastar-mastering-the-real-time-strategy-game-starcraft-ii/).
- Action space: about 10^26 legal actions per step in AlphaStar's parameterization; hundreds of units to control [AlphaStar blog](https://deepmind.google/discover/blog/alphastar-mastering-the-real-time-strategy-game-starcraft-ii/), [SC2LE](https://arxiv.org/abs/1708.04782).

## Progression and balancing
- LotV economy: resource quantities reduced and more workers at start (reduces early idle time, rewards aggression and territory) [LotV](https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void). Exact worker count (12) and mineral values: (recall).
- Patch 4.0.0 numbers: large mineral nodes 1,500 to 1,800, small 900, geysers 2,000 to 2,250; Nexus energy pool max 200, starts 50, Chrono Boost 50 energy; Mass Recall 50 energy with 130 s global cooldown; Shield Battery 75 minerals; Colossus Thermal Lance 200/200 to 150/150; Interceptors 15 minerals [Patch 4.0.0](https://liquipedia.net/starcraft2/Patch_4.0.0).
- Data point on balance method: 500-match study showed only a slight Terran early-pressure edge (as cited, [Series](https://en.wikipedia.org/wiki/StarCraft_(series))).
- Ladder: leagues and skill-based matchmaking added; WCS created 2012 as sanctioned circuit [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).
- Campaign economy: Terran campaign pays money per mission to buy units and upgrades; HotS has Kerrigan abilities plus unit evolution with two variants each [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty), [HotS](https://en.wikipedia.org/wiki/StarCraft_II:_Heart_of_the_Swarm).
- Damage-type counters (light/armored/massive, bonus damage): (recall).

## Story and quest design
- WoL: non-linear mission hub, 29 missions (26 per playthrough, 3 choice alternates, 1 secret); players take jobs for money while the story stays linear; mercenaries are enhanced standard units unlocked through play [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).
- Mission-specific rules as variety: lava that floods every five minutes, night-only enemy attacks, a single unit influencing an AI-run battle [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).
- HotS: 20 missions plus 7 evolution missions; the Leviathan hub with a personal chamber, evolution pit (Abathur); each Zerg unit can evolve into one of two variants; primal variants can't be produced [HotS](https://en.wikipedia.org/wiki/StarCraft_II:_Heart_of_the_Swarm).
- Campaign lacks mobile cloak detection and transports, so Dark Templar absent and Banshee/Ghost don't cloak: a design restriction to keep missions solvable [HotS](https://en.wikipedia.org/wiki/StarCraft_II:_Heart_of_the_Swarm).
- LotV: Artanis unifies the Protoss; prologue Whispers of Oblivion (3 missions), epilogue Into the Void; Nova Covert Ops nine missions [LotV](https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void).
- Story reception was divided (GameTrailers praised, Eurogamer criticized dialogue) [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).

## Enemy and opponent intelligence
- Built-in AI levels exist; DeepMind's supervised agent beat the "Elite" built-in AI in 95% of games [AlphaStar blog](https://deepmind.google/discover/blog/alphastar-mastering-the-real-time-strategy-game-starcraft-ii/). Level names and cheating tiers: (recall).
- AlphaStar's strategies: early cheese (fast cannons, Dark Templar) abandoned for economy-first over-extension; sacrificing two Oracles to wreck workers; camera version exceeded 7000 MMR [AlphaStar blog](https://deepmind.google/discover/blog/alphastar-mastering-the-real-time-strategy-game-starcraft-ii/).
- AlphaStar reached Grandmaster (top 0.2%) in Aug 2019; a human beat it with an all-air composition, exposing blind spots [AlphaStar wiki](https://en.wikipedia.org/wiki/AlphaStar_(software)).
- Delay between observation and action averaged 350 ms [AlphaStar blog](https://deepmind.google/discover/blog/alphastar-mastering-the-real-time-strategy-game-starcraft-ii/).
- Baseline learning agents reached only novice level in mini-games and "little progress" on the full game, which indicates AI difficulty [SC2LE](https://arxiv.org/abs/1708.04782).

## Feel
- Large pro scene; WCS since 2012; SC2 early on called the largest esport in the world [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).
- Collegiate Starleague grew to 100+ North American colleges [Pro scene](https://en.wikipedia.org/wiki/Professional_StarCraft_competition).
- Players disliked missing LAN play (250,000+ signatures); the patch 2.0.4 "Players Near You" partly addressed it [WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty).
- Zerg art reworked for overhead readability before WoL [Zerg](https://en.wikipedia.org/wiki/Zerg).
- Input forgiveness: smart-casting, auto-mining, chrono automation, and multi-select 255 cap (recall).

## Primitives to steal
- **Banked Energy Boost (Chrono Boost)** - spend structure energy (50) to speed production; the 4.0 form allows multi-structure use. Why: gives a macro skill verb with a clear cost. Avoid in low-APM settings.
- **Campaign Mercenary Hub** - money-for-jobs mission select where wealth buys units and upgrades, plus mission-specific rule twists. Why: variety and agency without branching story. Needs content per mission.
- **Evolution Pair Choice** - each unit has two evolution variants chosen between missions. Why: cheap build space with identity. Not for single-class games.
- **Economy Compression for Pace** - fewer resources, more starting workers to cut idle early game and push aggression (LotV). Why: faster ramp. Risk: removes macro depth; test with data.
- **Ladder Plus Matchmaking** - ranked leagues with skill-based matching. Why: retention for competitive play. Needs player base.
- **Human-Like Agent Constraint** - cap APM, camera and reaction time for opponents (AlphaStar: APM about 280, 350 ms delay). Why: perceived fairness. Applies to any AI-vs-human game.

## What the designers said
- Dustin Browder (March 2013, paraphrase): the team would try to shorten the gap between expansions, though fast and efficient development had not traditionally been Blizzard's strength ([LotV](https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void)).
- Browder (Nov 2013, paraphrase): he was happy with the LotV story but felt missions and campaign mechanics needed more work to feel Protoss ([LotV](https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void)).
- Rob Pardo (June 2008): campaign about one-third complete; planned as a trilogy ([WoL](https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty)).
- GDC/Game Developer postmortem content could not be fetched.

## Sources
- https://en.wikipedia.org/wiki/StarCraft_II:_Wings_of_Liberty
- https://en.wikipedia.org/wiki/StarCraft_II:_Heart_of_the_Swarm
- https://en.wikipedia.org/wiki/StarCraft_II:_Legacy_of_the_Void
- https://liquipedia.net/starcraft2/Patch_4.0.0
- https://deepmind.google/discover/blog/alphastar-mastering-the-real-time-strategy-game-starcraft-ii/
- https://en.wikipedia.org/wiki/AlphaStar_(software)
- https://arxiv.org/abs/1708.04782
- https://en.wikipedia.org/wiki/Professional_StarCraft_competition
- https://en.wikipedia.org/wiki/StarCraft_(series)
- https://en.wikipedia.org/wiki/Zerg
