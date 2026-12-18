# Factorio (2020 1.0, 2016 early access; Wube Software)

## Core loop and session shape
- Harvest resources and automate mining, transport, processing and assembly to launch a rocket (base game win); blueprints reuse designs, circuits automate networks; enemies grow more aggressive with pollution, or can be set to peaceful [Wikipedia](https://en.wikipedia.org/wiki/Factorio).
- Loop in practice: hand-mine and craft, automate one science pack, research the next unlock, discover the next bottleneck, redesign. Seven base science packs form the spine: automation (5 s), logistic (6 s), military (10 s), chemical (24 s), production (21 s), utility (21 s), space (satellite launch yields 1,000 packs) [Wiki Science pack](https://wiki.factorio.com/Science_pack).
- Raw cost per pack escalates: automation 2 iron + 1 copper; logistic 5.5 iron + 1.5 copper; chemical 12 iron, 7.5 copper, 1.5 coal, 38.46 crude; utility 33.33 iron, 49.83 copper, 106.84 crude; space 57.54 iron, 101.79 copper, 306.92 crude [Science pack]. Synchronized assembler ratio 5:6:5:12:7:7 [Science pack].
- Space Age (21 Oct 2024) adds four planets, each with its own science pack and mechanic [Wikipedia; Science pack]. Development started mid-2012; early access 25 Feb 2016; 1.0 on 14 Aug 2020; team of 31 in Feb 2024; version 2.1 announced as last major update [Wikipedia; [FFF-440](https://factorio.com/blog/post/fff-440)].
- Session shape: very long runs (internal LAN playtest finished all planets in 53 h 15 min) [FFF-440]; the unit of a session is "one more bottleneck".

## Abilities and player possibilities
- Verbs: mine, craft, place belts, inserters, assemblers, power, pipes, trains, robots; write circuit logic; design blueprints; defend; research [Wikipedia].
- Belt tiers: transport 1.875 tiles/s, fast 3.75, express 5.625, turbo 7.5; throughput (speed x 8 items per tile) 15, 30, 45, 60 items/s; two lanes per belt; splitters preserve lanes [Wiki Belts](https://wiki.factorio.com/Belt_transport_system).
- Inserter swing speeds: burner ~0.79 turns/s, basic 0.86, long-handed 1.25, fast/bulk/stack 2.5; chest-to-belt rates 0.78 / 0.85 / 1.2 / 2.5 / 4.8 items/s (bulk) [Wiki Inserters](https://wiki.factorio.com/Inserters). Every tier is a visible throughput cap.
- Layout craft: main bus with multiples of four belts so undergrounds can cross, two free spaces per group of four, three to ten tiles between production builds, priority splitters, "fake" buses that look full but cannot deliver flow [Wiki Main bus](https://wiki.factorio.com/Tutorial:Main_bus).
- Research is a time formula: T = (T0 x P) / (L x S), S = (1 + lab bonus)(1 + module effects) [Wiki Research](https://wiki.factorio.com/Research); about 209 technologies by my count of the category listing, so approximate [Research].
- Gun turret: health 400, range 18, 10 shots/s, no power; damage boosted by multiplicative turret and ammo research; max 10 magazines per turret from inserters [Wiki Gun turret](https://wiki.factorio.com/Gun_turret).
- Mastery ceiling: compact designs, ratio planning, train networks, circuit logic, speedrunning; community mode Biter Battles pits teams feeding science to biters [FFF-448](https://factorio.com/blog/post/fff-448).

## Progression and balancing
- Progression is the research tree gated by science-pack colours; each pack introduces a new raw resource chain (oil for chemical, rails and modules for production), so the factory must be rebuilt rather than scaled [Science pack].
- Throughput ladder: 15 / 30 / 45 / 60 items/s belts and 0.86 to 2.5 swings/s inserters give every upgrade a legible number [Belts; Inserters].
- Pollution budget: chunks spread pollution at 2% per 64 ticks once at 15.0; tiles absorb per chunk per minute (water 1.536, grass 1.106, sand 0.922); trees absorb 0.001/s; producers per minute: stone furnace 2, electric drill 10, boiler 30 [Wiki Pollution](https://wiki.factorio.com/Pollution).
- Evolution: factor = total/(1+total); each increase multiplied by (1 - factor)^2. Sources: time 0.000004/s, destroyed spawner 0.002 each, pollution 0.0000009 per unit; spawn cooldown eases from 360 to 150 ticks; unit unlocks medium biter at 20%, small spitter 25%, medium spitter 40%, big biter and spitter 50%, behemoths 90% [Wiki Enemies](https://wiki.factorio.com/Enemies).
- Enemy stats (Nauvis): small biter 15 HP / 7 damage; medium 75 / 15; big 375 / 30; behemoth 3,000 / 90 with 12 flat + 10% resistances; worms behemoth 3,000 HP, range 48; spawner 350 HP (to 3,500 at max evolution), regen 1.2/s [Enemies].
- Evolution is driven by pollution produced, not pollution that spreads or is absorbed: containing pollution lowers attack frequency but not evolution speed [Pollution].
- Wube treats balance as mostly done: 2.1 excluded new planets, enemies and research trees because "happy with the game design" with "one or two exceptions" [FFF-440].
- Tuning example: asteroid damage made proportional to remaining health; mass-based platform drag `(weight/200)^0.8` replaced width-based drag after a poll (about 50% disliked it, 10% liked it) [FFF-448].

## Story and quest design
- No authored story or quests; the tech tree and the rocket are the goal, sandbox play [Wikipedia]. Optional achievements (e.g. no biter attacks until artillery) act as self-imposed quests [FFF-440].
- Structure comes from planets in Space Age: each new world demands a new solution (resource scarcity or special enemies such as Gleba's wrigglers, strafers, stompers; Vulcanus demolishers up to 300,000 HP) [Enemies].
- The learning curve is the narrative: new resource, new problem, new tool.

## Enemy and opponent intelligence
- Spawners absorb pollution to fund attack groups; if a chunk has more than 20 pollution each spawner absorbs 20 + 0.01 x chunk pollution every 64 ticks; groups launch every 1 to 10 minutes plus up to 2 minutes for stragglers [Pollution].
- Unit pollution cost in an attack: small biter 4, medium 20, big 80, behemoth 400; small spitter 4, medium 12, big 30, behemoth 200 [Pollution]. The enemy buys units with the pollution you generate, same idea as RimWorld raid points.
- Expansion: a candidate chunk is picked every 10 to 60 minutes; groups of 5 to 20; target chunks 3 to 5 chunks from existing spawners; worms by evolution (medium 0.3, big 0.5, behemoth 0.9) [Enemies].
- 2.1 changes to expansion: group size now scales with evolution and map settings up to 80, one big nest rather than ten tiny ones, build cooldown 30 s default (10 s Deathworld) so players can catch biters in the act, and a new alert when an expansion is built in radar coverage [FFF-445](https://factorio.com/blog/post/fff-445). Klonan: "I never had fun with the expansion groups."
- Targeting: military targets are attacked on sight; construction robots do not distract enemies; land mines are targeted only for the first 2 seconds after placement [Wiki Military units](https://wiki.factorio.com/Military_units_and_structures).

## Feel
- State is visible: belts move, machines animate, full vs starved belts tell the flow state; the wiki warns that a stalled belt can look full but not deliver [Main bus].
- Everything is grid-aligned and deterministic; ghost placement and blueprints reduce friction (blueprints per [Wikipedia]).
- Rocket silo animation was reworked in 2.1 to clarify crafting status and robot pickup [FFF-441](https://factorio.com/blog/post/fff-441).
- Input forgiveness examples: waiting for item drop cooldown indicators, no leaving with trash on platforms, request priority API to avoid deadlocks [FFF-441].
- Camera: top-down isometric; enemy attack waves show up as visible approaching groups (recall).

## Primitives to steal
- **Visible Throughput Ladder.** Every tier of a transport tool has a posted cap (belts 15/30/45/60 per second; inserters 0.86 to 2.5 swings per second) [Belts; Inserters]. Players always know the next bottleneck. Fails if numbers are hidden.
- **Pollution-Funded Enemy Budget.** Enemies spend what your factory emits: each biter costs pollution (4 / 20 / 80 / 400) and spawners absorb it per tick [Pollution]. Ties aggression to player behaviour, and clean-tech has value. Avoid if players cannot see the pollution map.
- **Squashed Evolution Curve.** factor = total/(1+total), increments times (1 - factor)^2, with separate rates for time, pollution, kills [Enemies]. Never caps abruptly, kill-spawners accelerates it, giving a risk/reward knob. Explain the rule or it feels random.
- **Pack-Coloured Tech Gating.** Each science pack needs a new resource chain, so tiers force redesign [Science pack]. Prevents "more of the same" progression.
- **Absorb-and-Spread Environmental Sink.** Tiles and trees absorb pollution at known rates (water 1.536 per chunk-minute) [Pollution]. Makes layout and landscape matter.
- **Late Deliberate Cooldown for Visible Enemy Builds.** Enemy base-building cooldown of 30 s gives the player a chance to intervene, and an alert fires in radar coverage [FFF-445]. Telegraph enemy growth rather than hiding it.

## What the designers said
- Klonan (FFF-445): "It would feel much more compelling and meaningful to have one large expansion nest rather than 10 tiny ones," and "If you do things right, people won't be sure you've done anything at all" [FFF-445](https://factorio.com/blog/post/fff-445).
- Wube (FFF-440): content is complete, with 2.1 limited to polish and QoL; the team is "happy with the game design" [FFF-440](https://factorio.com/blog/post/fff-440).
- Klonan on mixed payloads: waiting for more requests "wouldn't be intuitive", so the system overdelivers instead [FFF-441](https://factorio.com/blog/post/fff-441).

## Sources
- https://en.wikipedia.org/wiki/Factorio
- https://wiki.factorio.com/Enemies
- https://wiki.factorio.com/Pollution
- https://wiki.factorio.com/Belt_transport_system
- https://wiki.factorio.com/Inserters
- https://wiki.factorio.com/Tutorial:Main_bus
- https://wiki.factorio.com/Science_pack
- https://wiki.factorio.com/Research
- https://wiki.factorio.com/Military_units_and_structures
- https://wiki.factorio.com/Gun_turret
- https://factorio.com/blog/post/fff-440, fff-441, fff-444, fff-445, fff-447, fff-448 and https://factorio.com/blog/
