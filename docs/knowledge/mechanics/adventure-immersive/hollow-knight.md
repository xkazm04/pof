# Hollow Knight (2017, Team Cherry)

Research note: web search was unavailable (budget exhausted) and the HK wikis blocked fetches (401/402/403), so exact nail damage and boss HP tables are not verified.

## Core loop and session shape
- Explore a metroidvania world gated by abilities, fight, rest at a bench, die, recover the Shade, find new ability or charm ([saschb2b overview](https://saschb2b.github.io/game-mechanics/games/hollow-knight/)).
- About 10 connected regions; roughly 30 hours to credits, 50-80 hours to the true ending, 100+ for full completion with Pantheons (saschb2b overview).
- Origin: Ludum Dare 2013 jam game Hungry Knight by Ari Gibson and William Pellen; Kickstarter Nov 2014, goal A$35,000, raised over A$57,000 from 2,158 backers ([Wikipedia](https://en.wikipedia.org/wiki/Hollow_Knight)).
- Post-launch: four free DLCs in the year after 1.0 (Hidden Dreams, Lifeblood, Grimm Troupe, Godmaster) ([saschb2b lessons](https://saschb2b.github.io/game-mechanics/games/hollow-knight/lessons)); Godmaster adds five consecutive no-death Pantheon boss gauntlets (Wikipedia).
- Sales: 2.8 million by Feb 2019, over 15 million as of Aug 2025 (Wikipedia).

## Abilities and player possibilities
- Verbs: nail strike (large disjointed hitbox, attacking does not slow the Knight, hits push both sides back), pogo down-stab, dash, wall-cling, double jump, three spell types (Vengeful Spirit / Desolate Dive / Howling Wraiths), Focus heal ([CritPoints](https://critpoints.net/2017/06/22/hollow-knight-review/), [saschb2b soul](https://saschb2b.github.io/game-mechanics/games/hollow-knight/soul-and-focus)).
- One resource, two uses: Soul fuels both healing and spells, so each spend is offense vs defense (saschb2b lessons). Soul vessel cap 99; Focus costs 33 and heals 1 mask in about 1.5 s; each spell costs 33; each hit gains about 11 Soul (saschb2b soul).
- Build space: about 45 charms costing 1-5 notches; start with 3 notches, max 11; Salubra grants +1 at 4, 10, 18, 25 and 40 charms collected ([charms](https://saschb2b.github.io/game-mechanics/games/hollow-knight/charms-and-notches)). Typical builds carry 4-6 charms. About 1,000 pairwise charm interactions to balance (lessons).
- Synergies and trade-offs: Joni's Blessing +40% max HP but no healing; Soul Eater +50% Soul per hit (4 notches); Quick Focus about 1.0 s; Spell Twister -25% spell cost; Soul Catcher +20% Soul. Overcharming lets you equip past budget at double damage taken (charms, soul pages).
- Mastery ceiling: pogoing over enemies and hazards demands tracking horizontal and vertical movement and resets air options; critics call it one of the most dynamic mechanics (CritPoints). Charge attacks come in three types: heavy hit, multi-hit spin, long thin slash (CritPoints).

## Progression and balancing
- Health is single-pip masks, so enemies stay threatening without number scaling; late enemies pressure through positioning not stats (CritPoints). Mask shards: 4 = +1 max HP; vessel fragments: 3 = +1 Soul vessel (charms page inventory).
- Currency: Geo, dropped on death. Map purchases cost 30-80 Geo; Fragile charm repairs 200 / 350 / 450 Geo (charms, [map page](https://saschb2b.github.io/game-mechanics/games/hollow-knight/map-and-discovery)).
- Nail upgrades with Geo and Pale Ore (the example inventory shows 17 Pale Ore) (charms page). Exact damage per upgrade not verified here (recall: 5/9/13/17/21).
- Early difficulty is tame: critic did not die to early bosses, enemy placement is inconsiderate, invisible checkpoints near hazards punish (CritPoints). Difficulty is opt-in at the end: Steel Soul mode makes death permanent (Wikipedia).
- Map pacing: no default map; a new player's map is mostly empty for the first ~20 hours and early disorientation lasts about 5 hours (map page).

## Story and quest design
- No quest log or markers; lore arrives through NPC dialogue, tablets, boss arenas and Hunter's Journal entries; first pass collects things to revisit, second pass assembles the story ([map page](https://saschb2b.github.io/game-mechanics/games/hollow-knight/map-and-discovery)).
- Structure: kill three Dreamers to open the Temple of the Black Egg, then face the Infection source; three endings depending on the final fight (Wikipedia).
- Hunter's Journal as a collection hook: example shows 137/147 encountered, 110/147 completed (map page).
- Team Cherry wanted to recapture games where there "could be any crazy secret or weird creature" ([Wikipedia](https://en.wikipedia.org/wiki/Hollow_Knight)).

## Enemy and opponent intelligence
- Enemies have typically only 2-3 attacks and many are reused across areas; challenge comes from combining movement abilities with flying enemies late in the game (CritPoints).
- Telegraph quality varies: the moss knight's windup is a single frame, so players react to timing not visuals; the Lost Kin refight has short startups (CritPoints).
- Slash clashes can nullify an enemy attack while your own lands, but lose to double slashes (CritPoints).
- The Shade is a dynamic opponent: it uses your spells and nail and scales with weapon upgrades, and you fight it with the killer (CritPoints, [shade page](https://saschb2b.github.io/game-mechanics/games/hollow-knight/shade-on-death)).
- Bosses: Watcher Knights praised for two-at-once with aerial rolls countering air attacks; the Radiance deals 2 damage per hit, patterns never combine unfairly, spear gaps fit careful players (CritPoints).

## Feel
- Movement modelled on Mega Man X: no horizontal acceleration, strong aerial control, dash can interrupt a jump, aiming for "any hit could have been avoided up to the last moment" (Wikipedia).
- Hits reach through thin walls and platforms but not vines or switches (CritPoints); the "successful hit" sound plays on every use so confirmation is the enemy flash (CritPoints).
- Heal commitment: Focus roots about 1.5 s; the lessons page argues 1.0 s would be too easy and 2.0 s too punishing ([lessons](https://saschb2b.github.io/game-mechanics/games/hollow-knight/lessons)).
- Art: hand-drawn sketches scanned straight into the engine, kept simple to avoid protracted development (Wikipedia).

## Primitives to steal
1. **Notch budget.** Fixed slot pool 3 to 11, charms cost 1-5; ~1,000 pair interactions give identity; overcharm at double damage is an opt-in risk (charms page). Not when items are strictly better.
2. **Single-resource fork.** One Soul bar for heal and attack: every hit gained (about 11) is a choice; Focus 33, spells 33 (soul page). Not when you want pure resource-free combat.
3. **Fightable corpse run.** On death, Geo drops with a hostile Shade running your kit; die again first and it is lost; recovery restores max Soul (shade page). Why: active recovery is more memorable than a walk. Not in short-session mobile.
4. **Bought map.** Hum-to-find Cornifer, 30-80 Geo per region, map draws only after resting at a bench (map page). Why: exploration is the work. Not when onboarding is time-poor; dev hardest problem was balancing secrecy vs frustration (Wikipedia).
5. **Pogo reset.** Down-strike bounce refreshes air options, makes hazards platforms (CritPoints). Not without vertical combat.
6. **Heal-timing tuned in playtests.** About 1.5 s lock; below 1.0 s trivial, above 2.0 s punishing (lessons).

## What the designers said
- Team Cherry modelled movement so players feel any hit could have been avoided up to the last moment (paraphrase, [Wikipedia](https://en.wikipedia.org/wiki/Hollow_Knight)).
- The team named the map system the hardest design problem: balancing secrecy against frustration (Wikipedia).
- Influences named: Faxanadu, Metroid, Zelda II, Mega Man X (Wikipedia). Deeper interviews (PC Gamer map piece, Noclip) could not be read: PC Gamer returned only the standfirst.

## Sources
- [Wikipedia, Hollow Knight](https://en.wikipedia.org/wiki/Hollow_Knight) (fetched twice)
- [CritPoints review](https://critpoints.net/2017/06/22/hollow-knight-review/)
- saschb2b: [overview](https://saschb2b.github.io/game-mechanics/games/hollow-knight/), [charms and notches](https://saschb2b.github.io/game-mechanics/games/hollow-knight/charms-and-notches), [lessons](https://saschb2b.github.io/game-mechanics/games/hollow-knight/lessons), [soul and focus](https://saschb2b.github.io/game-mechanics/games/hollow-knight/soul-and-focus), [map and discovery](https://saschb2b.github.io/game-mechanics/games/hollow-knight/map-and-discovery), [shade](https://saschb2b.github.io/game-mechanics/games/hollow-knight/shade-on-death), [sources](https://saschb2b.github.io/game-mechanics/games/hollow-knight/sources)
