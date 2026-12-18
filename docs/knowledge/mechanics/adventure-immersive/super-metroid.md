# Super Metroid (1994, Nintendo R&D1 / Intelligent Systems)

Research note: the web-search budget ran out mid-lane, so sources are fetched pages only; dev-interview material is thin (marked recall or absent).

## Core loop and session shape
- Explore the planet Zebes, hit a blocked path, find an upgrade elsewhere, return and open the path. Areas link by doors and elevators; an automap and map computers reveal unexplored sections ([Wikipedia](https://en.wikipedia.org/wiki/Super_Metroid)).
- Opening is a linear Ceres tutorial that introduces core mechanics before the open planet ([Game Developer, Bille](https://gamedeveloper.com/design/the-invisible-hand-of-super-metroid)).
- Rooms are connected from the start; abilities are "drip-fed", so the world is open but soft-gated ([Game Developer, Boss Keys](https://gamedeveloper.com/design/looking-back-at-the-level-design-triumphs-of-i-super-metroid-i-)).
- Two-layer navigation: the player handles the immediate room while tracking a long-term route on a mental map; every new power-up makes them mentally revisit old rooms ([Bille](https://gamedeveloper.com/design/the-invisible-hand-of-super-metroid)).
- Session shape: save stations and the gunship restore health and ammo (Wikipedia). Three endings depend on completion time, best under three hours (Wikipedia), which creates a replay loop.
- Development: staff of 15 under Gunpei Yokoi, about half a year of approval then two years of development, goal stated as a "good action game" (Wikipedia).

## Abilities and player possibilities
- Verbs: run, jump, crouch, aim in eight directions while moving (first Metroid to do so), wall-jump, moonwalk, morph ball, bombs, spring ball, speed booster, hi-jump, space jump, grapple, X-ray scope ([Wikipedia](https://en.wikipedia.org/wiki/Super_Metroid)).
- Beam stacking: beams combine except Spazer and Plasma, which are mutually exclusive (Wikipedia). Charged beams triple base damage ([damage table](https://wiki.supermetroid.run/Damage)).
- Resources: energy (each tank +100, collecting one refills energy but not reserves) ([Energy Tanks](https://wiki.supermetroid.run/Energy_Tanks)); reserve tanks auto-trigger at zero energy (Wikipedia); missiles, supers, power bombs with fixed pickup expansions. Red doors open with five missiles (supermetroid.run Missiles page).
- Synergy/mastery ceiling: Screw Attack 2000 per frame, Shinespark 300 per frame, Blue Suit 500 per frame vs a 20-damage base beam ([Damage](https://wiki.supermetroid.run/Damage)). The speedrun scene exploits pseudo-screw and shinespark tech; the gap between intended and mastered play is the mastery ceiling.
- Risk/reward: heat rooms drain health, so Norfair reach is funnelled until the Varia Suit; Gravity/Varia suit also cut boss damage (Kraid body: Power 20 / Varia 10 / Gravity 5; [Kraid](https://wiki.supermetroid.run/Kraid)).

## Progression and balancing
- Weapon scale (uncharged): Power 20, Ice 30, Spazer 40, Wave 50, Plasma 150, Hyper 1000. Combos: Ice+Spazer 60, Wave+Spazer 70, Ice+Wave+Spazer 100, Ice+Wave+Plasma 300. Missile 100, Super 300, Bomb 30, Power Bomb 200 ([Damage](https://wiki.supermetroid.run/Damage)).
- Enemy HP ladder: Zeb 9, Kamer 20, Waver 30, Sciser 200, Holtz 900, Kihunter 1800; bosses Bomb Torizo 800, Spore Spawn 960, Kraid 1000, Phantoon 2500, Draygon 6000, Golden Torizo 13500, Ridley 18000 ([Enemies](https://wiki.supermetroid.run/Enemies)). Boss HP grows roughly 18x from first to last; player damage per shot grows 5-7x via Plasma/combos, plus supers.
- Adaptive drop economy: Tier I drops (small energy, large energy, missile, nothing) and fixed Tier II (super, power bomb). Waver table: nothing 2%, missile 24%, small energy 24%, large energy 24%, super 24%, power bomb 4%. If missiles are full but energy is not, energy drops rise from 24% to 35% each; if energy is full but missiles are not, missile odds go 24% to 46% to 68%. When total energy (with reserves) is below 30, drops are forced to energy until energy reaches 50 ([Enemies](https://wiki.supermetroid.run/Enemies)). This is a hidden dynamic-difficulty rubber band.
- Gating: gradual power-ups unlock layers; soft barriers (unusual terrain, doors) signal "not yet" instead of hard walls ([Boss Keys write-up](https://gamedeveloper.com/design/looking-back-at-the-level-design-triumphs-of-i-super-metroid-i-)).
- Sequence breaks are tolerated: the Spazer is reachable by wall jump ahead of the officially required High Jump Boots ([Bille](https://gamedeveloper.com/design/the-invisible-hand-of-super-metroid)).

## Story and quest design
- No quest log. Story is told through place: Ceres prologue, a scripted statue room that locks after the first boss, Ridley's lair with an empty shattered Metroid container implying the hatchling escaped ([Bille](https://gamedeveloper.com/design/the-invisible-hand-of-super-metroid)).
- Optional rescue: saving the Dachora and Etecoons changes the ending cutscene (Wikipedia).
- Animals demonstrate verbs: three Etecoons show the wall jump; a creature shows the speed-charge crouch (Bille).
- Music is scripted to hold the cave track until the player is back outdoors, then a grander theme plays (Bille).

## Enemy and opponent intelligence
- Bosses are pattern checks for the newest verb, not AI directors. Phantoon: 12 opening patterns (6 in round 1, 6 for later rounds), eye open for 15 frames (25%), 30 (37.5%) or 60 (37.5%); eye-open speed fast/mid/slow about 25/37.5/37.5%; flames in four spacing patterns at 25% each ([Phantoon](https://wiki.supermetroid.run/Phantoon)).
- Phantoon damage to Samus: Gravity 10, Varia 20, Power 40 (Phantoon page). Opening damage thresholds (300 in one barrage, 400 after the third) decide whether he disappears; a non-lethal Super triggers an 18-second invulnerable enrage with 8 flame waves at 128-frame intervals.
- Kraid is vulnerable only via the open mouth; the mouth cycle is 5 positions (10/10/64/10/10 frames); hitting the eye opens the mouth. Body 20/10/5, claw 10/5/2, stones 2/1/0 damage by suit ([Kraid](https://wiki.supermetroid.run/Kraid)).
- Kraid scale gag: a weak clone appears first, then the real Kraid fills the screen, reprising Metroid 1 on a larger scale (Bille).
- Weakness: the Wrecked Ship boss Phantoon appears with no preceding map hint, criticised by Bille.

## Feel
- Reserve tanks and save-room economy forgive deaths; energy refill drops tuned to your need keep attrition fair (Enemies page).
- Teaching without text: the run-button room has a brittle floor that drops you unless you run, and the game never prints the control ([Bille](https://gamedeveloper.com/design/the-invisible-hand-of-super-metroid)).
- SNES audio: 8 sample channels vs 3 PSG + noise on the NES; 24 Mbit cartridge ([Wikipedia](https://en.wikipedia.org/wiki/Super_Metroid)).
- Frame-level windows: Phantoon vulnerability windows of 8 or 15 frames and a 9-frame missile cooldown ([Phantoon](https://wiki.supermetroid.run/Phantoon)) show the combat is tuned in frames.

## Primitives to steal
1. **Turn-around wall.** The first path right is blocked by a visibly breakable wall, forcing left; the player reads "I lack a tool" ([Bille](https://gamedeveloper.com/design/the-invisible-hand-of-super-metroid)). Why: nonlinearity without a prompt. Not when the lock looks like a bug.
2. **Tutorial in a dead end.** Show a verb in a safe room (animals, bait blocks), then require it later. Bille notes two grapple tutorial rooms before a required third. Not for verbs players use constantly.
3. **Need-aware loot table.** Drop odds rebalance to what the player lacks: energy below 30 forces energy drops until 50; full-ammo shifts odds to energy ([Enemies](https://wiki.supermetroid.run/Enemies)). Why: invisible dynamic difficulty. Not when drops must read as truthful RNG for a loot-chase.
4. **Optional-upgrade safety net.** Wrong paths still yield items, so exploring is never wasted (Bille). Not in games where pacing relies on a single route.
5. **Armor-scaled damage.** Suits divide damage (Gravity 10, Varia 20, Power 40 for Phantoon) so one boss stays relevant across item states ([Phantoon](https://wiki.supermetroid.run/Phantoon)). Not if the sequence-break tolerance is meant to punish.
6. **Weak-point mouth cycle.** A multi-position vulnerability cycle with long wide-open frame (64 of 94 frames) gives readable burst windows ([Kraid](https://wiki.supermetroid.run/Kraid)).

## What the designers said
- Sakamoto said the team waited until a "true action game" was needed, to set up Samus's return ([Wikipedia](https://en.wikipedia.org/wiki/Super_Metroid), paraphrased).
- Stated primary goal: make a "good action game" (Wikipedia). No other direct designer talk was retrievable this session.

## Sources
- [Bille, The Invisible Hand of Super Metroid (Game Developer)](https://gamedeveloper.com/design/the-invisible-hand-of-super-metroid)
- [Game Developer, level design triumphs (Boss Keys)](https://gamedeveloper.com/design/looking-back-at-the-level-design-triumphs-of-i-super-metroid-i-)
- [Wikipedia, Super Metroid](https://en.wikipedia.org/wiki/Super_Metroid)
- [Super Metroid Speedrun wiki: Damage](https://wiki.supermetroid.run/Damage), [Enemies](https://wiki.supermetroid.run/Enemies), [Phantoon](https://wiki.supermetroid.run/Phantoon), [Kraid](https://wiki.supermetroid.run/Kraid), [Energy Tanks](https://wiki.supermetroid.run/Energy_Tanks), [Missiles](https://wiki.supermetroid.run/Missiles), [Bosses](https://wiki.supermetroid.run/Bosses)
