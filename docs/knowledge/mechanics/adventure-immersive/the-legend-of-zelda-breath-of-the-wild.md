# The Legend of Zelda: Breath of the Wild (2017, Nintendo EPD)

Research note: WebSearch budget was exhausted and fandom/zeldadungeon/GamesBeat/StrategyWiki returned 403/402, so exact enemy-scaling and durability tables could not be fetched. Items without a link are (recall) from memory. Read: 3 pages.

## Core loop and session shape
- See a landmark, route there by climbing/gliding, find something (shrine, Korok, camp, enemy), get a reward that makes the next trip easier. Walls and mountains are meant to invite exploration, not block it ([Engadget GDC](https://www.engadget.com/2017/03/12/breath-of-the-wild-gdc-talk/)).
- Players travel at their own pace: any surface is climbable, the paraglider cushions falls, travel options are walking, horses, gliding, shield-surfing ([Game Developer](https://gamedeveloper.com/design/5-design-lessons-learned-from-i-the-legend-of-zelda-breath-of-the-wild-i-)).
- The game can be beaten without finishing the story; players can skip ahead to late dungeons ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).
- Development began right after Skyward Sword (2011), ~5 years; began as a pseudo-2D prototype to test physics puzzles ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild), [Engadget](https://www.engadget.com/2017/03/12/breath-of-the-wild-gdc-talk/)).

## Abilities and player possibilities
- Verbs: run, climb, swim, glide, all limited by stamina; lock-on; weapon-less kills such as rolling boulders ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).
- Sheikah Slate: waypoints, camera for the Compendium, remote bombs, metal manipulation, ice blocks on water, time-freeze of objects ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).
- "Multiplicative" design: many permutations of player actions, items, terrain and reactive objects; examples are fanning a bomb to propel it, felling a tree to bridge a gap ([Engadget](https://www.engadget.com/2017/03/12/breath-of-the-wild-gdc-talk/)). A torch bakes an apple; a rod turns Chuchu Jelly elemental ([Game Developer](https://gamedeveloper.com/design/5-design-lessons-learned-from-i-the-legend-of-zelda-breath-of-the-wild-i-)). Metal attracts lightning in storms ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).
- Cooking: ingredients combine into meals/elixirs restoring health/stamina or granting heat/cold resistance, strength, etc. ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)). Scarcity of food pushes hunting and gathering ([Game Developer](https://gamedeveloper.com/design/5-design-lessons-learned-from-i-the-legend-of-zelda-breath-of-the-wild-i-)).
- Mastery ceiling: parry/flurry rush, shield-surfing, fire-arrow barrels, stasis-launch (recall).
- Cut features: dual hookshots removed because they gave too much mobility and broke climbing ("like Spider-Man"); GamePad touch features dropped as distracting ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).

## Progression and balancing
- Four Spirit Orbs from shrines trade for one extra heart or stamina segment; Korok Seeds (900 total) expand weapon/shield/bow inventory ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)). Shrine total 120 (recall).
- Weapons and shields break; Master Sword is the only unbreakable weapon but needs a ~10-minute recharge after extended use, and requires at least 13 hearts to claim ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)). Rationale: earlier Zelda let one preferred weapon last the whole game; durability forces adapting to every weapon found ([Game Developer](https://gamedeveloper.com/design/5-design-lessons-learned-from-i-the-legend-of-zelda-breath-of-the-wild-i-)). Critics disliked it (e.g. Jim Sterling's 7/10 review, per Wikipedia).
- Enemy rank rises with Link's defeat count / time (hidden points system, (recall); exact thresholds not verified). Master Mode (DLC) raises enemy ranks by one, speeds rank levelling, widens perception and adds slow regeneration ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).
- No level gating: Hyrule Castle is reachable from the start (recall); power comes from hearts/stamina/food, not levels.

## Story and quest design
- Link wakes in the Shrine of Resurrection, recovers memories by visiting past locations, frees four Divine Beasts (each an extended puzzle built around an animal and element), claims the Master Sword, fights Ganon in Hyrule Castle; recovering all memories unlocks a post-credits scene ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).
- Aonuma wanted to rethink Zelda conventions including the fixed dungeon order ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)). Story is told through optional memories and environment; Link stays silent.
- Situations over canned puzzles: the game sets a goal and leaves the approach open ([Engadget](https://www.engadget.com/2017/03/12/breath-of-the-wild-gdc-talk/)).

## Enemy and opponent intelligence
- Guardians (corrupted Sheikah machines) guard ruins; laser telegraph and parry reflect (recall for specifics). Lynels, camps with explosive barrels (recall).
- Enemies obey the same physics/chemistry as the player (wet metal weapons conduct lightning, fire spreads in grass) (recall for specifics; chemistry rules per Wikipedia).
- Master Mode shows the tuning knobs the designers consider relevant: perception radius, rank, regen ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).

## Feel
- Cel-shaded yet detailed look chosen as a balance between playability and realism ([Engadget](https://www.engadget.com/2017/03/12/breath-of-the-wild-gdc-talk/)). Runs at 30 fps on both Wii U and Switch; Switch 900p docked / 720p handheld ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).
- Triangle design for sightlines: largest triangles are landmarks, medium triangles hide what is behind them, smallest set pacing; towers were first used to enforce linearity and were moved to encourage off-path exploration ([Game Developer](https://gamedeveloper.com/design/5-design-lessons-learned-from-i-the-legend-of-zelda-breath-of-the-wild-i-), citing CEDEC 2017).
- Glider softens the cost of impulsive jumps, so risk is tolerated.

## Primitives to steal
1. **Rule-set chemistry (multiplicative design).** A few global element/material rules apply to every object; verbs multiply instead of add. Why: solutions the designer never scripted. Not when set pieces need exact authoring or you cannot afford a global rule test pass.
2. **Triangle sightline terrain.** Three size tiers: landmark / occluder / pacing. Why: players always see a goal and always have an over-or-around choice. Not for flat or corridor games.
3. **Durability as forced variety.** Consumable weapons push the player through the whole item set. Why: variety only matters if the design forces use. Not when players value attachment to a signature weapon (provide a legendary exception, as the Master Sword with recharge).
4. **Soft-cost traversal.** Climb anything, pay stamina, glide to soften falls. Why: exploration risk is bounded so players commit. Not where level geometry must gate.
5. **Situation not puzzle.** Give a goal and reactive objects, accept any solution that obeys the rules. Why: ingenuity is rewarded. Not where you need telemetry on a single intended path.
6. **Non-linear gate.** Late content reachable from the start, power from resources. Why: player-set difficulty. Not when story beats need order.

## What the designers said
- Aonuma: the physics engine "underpins everything in the world," so things behave logically and several solutions exist ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).
- Fujibayashi, Takizawa, Dohta (GDC 2017): the aim was "multiplicative" play where physics and chemistry give many intuitive solutions ([Engadget](https://www.engadget.com/2017/03/12/breath-of-the-wild-gdc-talk/)).
- Aonuma: Nintendo wanted a Zelda where players enjoy getting lost ([Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)).

## Sources
- [Engadget GDC recap](https://www.engadget.com/2017/03/12/breath-of-the-wild-gdc-talk/)
- [Game Developer: 5 design lessons](https://gamedeveloper.com/design/5-design-lessons-learned-from-i-the-legend-of-zelda-breath-of-the-wild-i-)
- [Wikipedia](https://en.wikipedia.org/wiki/The_Legend_of_Zelda:_Breath_of_the_Wild)
