# Wreckfest (2018, Bugbear Entertainment)
> Research note: web search budget ran out mid-lane, so this file rests on fetched pages only (Wikipedia, GamingBolt interview, PC Gamer review, two community guides). Designer interview pages (Red Bull) returned empty. Items marked (recall) are unverified.

## Core loop and session shape
- Two event families: banger racing and demolition derby. Win by finishing first, or by being the sole survivor of a derby ([Wikipedia](https://en.wikipedia.org/wiki/Wreckfest)).
- Career: championships lead to faster cars and more championships, with special events (lawnmower and destruction races) as palate cleansers; a roughly twenty-car garage of unlicensed vehicles ([PC Gamer](https://pcgamer.com/wreckfest-review)).
- Modes: career, multiplayer (24 players per PC Gamer), custom events ([Wikipedia](https://en.wikipedia.org/wiki/Wreckfest)).
- Design goal from the developers: one car and one track should offer enough play to last; car building adds depth on top ([GamingBolt interview](https://gamingbolt.com/next-car-game-interview-destruction-engine-next-gen-development-and-modding)).
- Compared with Burnout, "somewhat slower and more strategic" ([Wikipedia](https://en.wikipedia.org/wiki/Wreckfest)).

## Abilities and player possibilities
- Verbs: drive, brake early, ram, block, shunt rivals into barriers, draft on straights ([Wikipedia](https://en.wikipedia.org/wiki/Wreckfest), [ludo.guide](https://www.ludo.guide/guide/wreckfest/tips-secrets/exploiting-ai-behavior/ai-opponent-strategies)).
- Players balance defensive moves (avoid, block) against aggressive ones (ram) to eliminate rivals and earn points ([Wikipedia](https://en.wikipedia.org/wiki/Wreckfest)).
- Build space: buy, customize and upgrade vehicles. Suspension (soft for dirt, stiff for tarmac, mixed in between, surface percentages shown), gear ratio (long = top speed, short = acceleration; avoid hitting top speed before the longest straight), differential and brake balance for advanced players ([Cultured Vultures](https://culturedvultures.com/?p=114722)).
- Armour upgrades protect against big hits but cost speed and acceleration ([Cultured Vultures](https://culturedvultures.com/?p=114722)): a weight-versus-protection trade-off.
- Driving aids can each be switched off: traction control, stability control, ABS ([ludo.guide](https://www.ludo.guide/guide/wreckfest/getting-started/difficulty-settings-impact)).
- Mastery ceiling: heavy-versus-light car matchups, impact-speed management, line choice to exploit AI; PC Gamer praises "taking unconventional lines to exploit opponents".

## Progression and balancing
- Damage model: each vehicle has an overall health pool plus armour on front, back and both sides. Losing armour on one side raises overall damage taken. Faster impact means more damage dealt and less taken ([Cultured Vultures](https://culturedvultures.com/?p=114722)). No numeric values are published in the pages read.
- Per-side armour makes position of the hit matter, so "aim for the weak side" is a learnable rule.
- Four AI difficulty tiers: Easy (slower, more mistakes), Normal, Hard (blocks, rams, near-perfect lines), Expert (exploits weaknesses; maxed cars suggested) ([ludo.guide](https://www.ludo.guide/guide/wreckfest/getting-started/difficulty-settings-impact)).
- Independent damage dials for opponent and player: Light, Normal, Heavy, Realistic (a single well-placed hit can cripple a car). Suggested curve: early Normal/Normal/all aids; mid Hard AI and Heavy opponent damage, aids off one at a time; late Expert and Realistic ([ludo.guide](https://www.ludo.guide/guide/wreckfest/getting-started/difficulty-settings-impact), community-written).
- Car economy: win events, buy and upgrade cars; PC Gamer calls unlocking parts "secondary to the destruction".

## Story and quest design
- No narrative. Structure is championship ladders plus novelty events (lawnmower races, destruction races) ([PC Gamer](https://pcgamer.com/wreckfest-review)).
- Story is told through play: a car that arrives dented in lap 3 is the story of lap 1.
- Early-access era shows the pitch was the physics, not content: two cars and three tracks at the start, over $1 million sales in the first week of Steam Early Access (Jan 2014) ([Wikipedia](https://en.wikipedia.org/wiki/Wreckfest)).

## Enemy and opponent intelligence
- Race AI follows fairly predictable lines and brakes early into corners; the first lap is chaotic; late-braking dives and light rear-bumper taps force AI wide or into spins; AI is slow to block a draft pass ([ludo.guide](https://www.ludo.guide/guide/wreckfest/tips-secrets/exploiting-ai-behavior/ai-opponent-strategies)).
- Derby AI is aggressive throughout; in small arenas AI cars circle and ram each other so waiting on the outside pays; damaged cars are easy eliminations (same source).
- Heavy contact can draw penalties in races (same source), so aggression has a rule cost.
- Player sentiment is split on fairness: some call the AI cheating, others fair ([Steam thread](https://steamcommunity.com/app/228380/discussions/0/4355617246781833989), not fetched, snippet only; (recall)).

## Feel
- Soft-body deformation: dents form where the hit lands, sized to the hit, rather than swapping preset damage meshes; panels like doors and hood can be torn off ([GamingBolt](https://gamingbolt.com/next-car-game-interview-destruction-engine-next-gen-development-and-modding)).
- Physics is the main CPU load: "our emphasis on physics uses up pretty much all processing power it can get its hands on" (same source). Engine ROMU; physics engine lineage goes back to Rally Trophy (2001).
- Fully destructible environments were tested and found "no fun to race in"; focus stayed on car destruction (same source).
- PC Gamer: visual damage has little effect on handling, which suits the game; physics and handling "have real weight". Wikipedia says damage does affect handling realistically, so the two sources disagree; Realistic damage mode presumably tilts it.
- 60 fps stable on a GTX 1070 above 1080p (PC Gamer): feel depends on frame rate.

## Primitives to steal
1. **Per-side armour plus health pool.** Rule: separate directional armour layers feeding one health pool, with a side's loss raising total damage taken. Why: makes hit location a decision and gives a readable weakness. Not for: games where damage should be hidden or uniform.
2. **Speed-scaled impact exchange.** Damage dealt rises and damage taken falls with impact speed ([Cultured Vultures](https://culturedvultures.com/?p=114722)). Why: rewards committing to a hit; stops slow bumper-tapping from being optimal. Not for: very low top speed arenas.
3. **Two independent damage dials (opponent and player) as difficulty.** Light/Normal/Heavy/Realistic on each side separately. Why: lets a player tune wrecking fun apart from AI skill. Cost: more settings to explain.
4. **Weight-for-protection upgrade.** Armour buys survival and costs acceleration/top speed. Why: a build choice with no strictly dominant answer. Not for: games with one-axis stat upgrades.
5. **Test-then-drop spectacle rule.** The team prototyped full destructibility and dropped it because it was no fun to race in. Why: limit destruction to the part the player drives. 
6. **Derby AI that fights itself.** In small arenas AI cars ram each other, leaving the player an opportunistic strategy. Why: cheap emergent pacing. Not for: when the player must stay the target.

## What the designers said
- The team deliberately keeps the game scalable and light for fans while leaving room for powerful PCs; fully destructible areas "no fun to race in" ([GamingBolt interview, 2013](https://gamingbolt.com/next-car-game-interview-destruction-engine-next-gen-development-and-modding)).
- They plan modding support, citing FlatOut's longevity, with tools to export models rather than full editors (same interview).
- Earlier damage tech was reused from Ridge Racer Unbounded ([GamingBolt](https://gamingbolt.com/bugbear-entertainment-reveals-how-damage-modeling-works-in-next-car-game)).

## Sources
- https://en.wikipedia.org/wiki/Wreckfest
- https://en.wikipedia.org/wiki/Wreckfest_2
- https://gamingbolt.com/next-car-game-interview-destruction-engine-next-gen-development-and-modding
- https://gamingbolt.com/bugbear-entertainment-reveals-how-damage-modeling-works-in-next-car-game
- https://pcgamer.com/wreckfest-review
- https://www.ludo.guide/guide/wreckfest/tips-secrets/exploiting-ai-behavior/ai-opponent-strategies
- https://www.ludo.guide/guide/wreckfest/getting-started/difficulty-settings-impact
- https://culturedvultures.com/?p=114722
