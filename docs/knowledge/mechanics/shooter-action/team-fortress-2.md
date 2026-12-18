# Team Fortress 2 (2007, Valve)
> Deep pass 2026-12-18. Numbers are from the TF2 wiki pages linked inline (current patch values unless noted). (recall) = unverified memory.

## Core loop and session shape
- Two teams (RED / BLU) of 12v12 casual or 6v6 ranked fight over objectives, not kills. Modes: Attack/Defend (each capture adds several minutes), Control Points (3 or 5, unlocking in order), King of the Hill (180 s of hold time, not continuous), Payload (cart rolls back if unpushed, checkpoints add time), CTF (3 captures; dropped intel returns after 1 min) ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- Respawn waves and a timer keep rounds short; Arena removes respawns. Mann vs. Machine (MvM) is a 6-player co-op wave defense with a credit economy ([MvM wiki](https://wiki.teamfortress.com/wiki/Mann_vs._Machine)).
- Valve built "three or four" versions of the game before the shipping design; the realistic modern-war pitch, with a Commander class, was dropped (players ignored orders; realistic art clashed with rocket-jumping and magic healing) ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2), [GameDeveloper](https://gamedeveloper.com/art/in-depth-how-valve-makes-art-to-enhance-gameplay)).

## Abilities and player possibilities
- Nine classes in three roles (Offense: Scout/Soldier/Pyro; Defense: Demoman/Heavy/Engineer; Support: Medic/Sniper/Spy), each with primary, secondary, melee (Engineer and Spy get extra slots) ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- Base health and speed are the main differentiator: Scout 125 HP at 133% speed (double jump, counts as 2 on points); Soldier 200 HP at 80%; Heavy 300 HP at 77%, drops to 15% speed when a Brass Beast is spun up; Medic 150 HP at 107%; Sniper zoomed speed 27% ([Classes](https://wiki.teamfortress.com/wiki/Classes)).
- Self-damage verbs are movement tools: Soldier rocket jump and Demoman sticky jump trade health for mobility ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- Medic pairing is the central synergy: heal builds an ÜberCharge. Medi Gun fills 2.5%/s (40 s) on a target under 142.5% HP, half that on overhealed targets; Uber lasts 8 s on one patient (5.33 s on 2, 4.0 s on 3). Kritzkrieg fills faster (32 s) and gives guaranteed crits; Quick-Fix heals up to 302.4/s; Vaccinator gives 75% resistance to one damage type per shield (2.5 s, 25% of meter) ([Übercharge](https://wiki.teamfortress.com/wiki/%C3%9Cbercharge)).
- Engineer sentry: L1 150 HP / 130 metal, L2 180 HP (+200), L3 216 HP (+200, adds rockets every 3.06 s); ammo costs 1 metal per bullet. Wrangler roughly doubles DPS and adds a shield for two-thirds of incoming fire but locks the Engineer for 3 s after switching away ([Sentry Gun](https://wiki.teamfortress.com/wiki/Sentry_Gun)).
- Spy: disguise, cloak, backstab (2x victim current health, 6x with crit, per damage page), sapper disables buildings; sapped sentries take 33% resistance and cannot be picked up ([Sentry Gun](https://wiki.teamfortress.com/wiki/Sentry_Gun)).
- Mastery ceiling: Pyro airblast reflects rockets and sentry rockets; Pomson drains Uber 10% inside 512 HU; telefrags kill Uber targets ([Übercharge](https://wiki.teamfortress.com/wiki/%C3%9Cbercharge)).

## Progression and balancing
- No in-match progression. Balance is rock-paper-scissors by class plus map objective pressure; unlockable weapons add sidegrades (item system; details (recall)).
- Damage model: Base x splash x resist x distance modifier. Distance modifier 1.5 at 0 HU, 1.0 at 512, 0.5 at 1024+; rocket launcher 125% at point blank; Scout primaries 175%; melee, sniper rifles, grenade launchers are always 1.0 ([Damage](https://wiki.teamfortress.com/wiki/Damage)).
- Random spread (about 15% variance) is disabled on official servers since the 2 July 2015 patch; Flamethrower starts at 50% damage and reaches full after 0.9 s, minigun after 1 s spin-up ([Damage](https://wiki.teamfortress.com/wiki/Damage)).
- Crits: 3x damage; mini-crit 1.35x. Random crit chance is performance-based since 2 Feb 2009: base 2% scaled 1x to 4x by damage dealt in the last 20 s (800 damage = max, 8% natural); melee base 15% rising to 60%. Rapid-fire weapons roll once per second and grant 2 s of crits. Earlier version: base 5%, threshold 1600 ([Critical hits](https://wiki.teamfortress.com/wiki/Critical_hits)).
- Matchmaking: ranked 6v6 with 13 ranks introduced 7 July 2016; casual 12v12 with hidden rating; competitive formats Highlander (9v9, one per class) and Prolander (7v7) ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- Free-to-play (23 June 2011) multiplied revenue about 12x in nine months; Valve paid over $10M to 400+ community contributors by June 2013 ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- MvM economy: credits dropped by robots go to all players; $100 bonus for collecting everything, $50 if missing 5% or less; upgrades persist per class and can be fully refunded between waves; wave rated F to A+ ([MvM wiki](https://wiki.teamfortress.com/wiki/Mann_vs._Machine)).

## Story and quest design
- Story is not in the match. It is told through the "Meet the Team" shorts, comics and class voice lines; writer Chet Faliszek framed voices as how 1960s people would expect the classes to sound ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- Weir's analysis: class personalities are gameplay information. Scout's rapid taunts match circle-strafing, Spy's sly voice matches stabbing; stereotypes are a feature in a game demanding quick instinct ([GameDeveloper](https://gamedeveloper.com/game-platforms/analysis-personality-in-i-team-fortress-2-i-)).
- MvM is the closest to quests: missions grouped into tours of duty, end-of-mission item drops, tour-completion rewards ([MvM wiki](https://wiki.teamfortress.com/wiki/Mann_vs._Machine)).

## Enemy and opponent intelligence
- Opponents are humans, so "AI" is mostly in MvM robots: Sentry Busters spawn when a sentry passes kill/damage thresholds and chase Engineers who relocate; robot Snipers hold range and cannot headshot; robot Spies spawn near the player not looking at them; robot Engineers teleport in and build their own forward spawn ([MvM wiki](https://wiki.teamfortress.com/wiki/Mann_vs._Machine)).
- Bomb carrier taunts trigger stacking buffs: 5 s defense, then 15 s +45 HP/s regen, then 15 s unlimited crits; carriers move at half speed ([MvM wiki](https://wiki.teamfortress.com/wiki/Mann_vs._Machine)). A telegraphed escalating clock pressures the team to kill the carrier early.
- Tanks ignore knockback and resist 75% of minigun damage so one counter cannot trivialize them ([MvM wiki](https://wiki.teamfortress.com/wiki/Mann_vs._Machine)).
- Difficulty: five MvM tiers (Normal to Nightmare); wave loss restarts the wave ([MvM wiki](https://wiki.teamfortress.com/wiki/Mann_vs._Machine)).

## Feel
- Readability hierarchy: team by color, class by silhouette (body proportions, weapons, shoes/hats/clothing folds), selected weapon by highest contrast at chest level, gradient dark feet to light chest ([Valve GDC08 slides](https://cdn.fastly.steamstatic.com/apps/valve/2008/GDC2008_StylizationWithAPurpose_TF2.pdf)).
- Warm vs cool palettes: RED warm, natural materials, angular; BLU cool, industrial, orthogonal ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- Art technique: Leyendecker conventions (warm-to-cool shading shift, saturation at the terminator, interior folds echoing silhouette, rim highlights instead of outlines) plus Gooch-style shading ([GDC08](https://cdn.fastly.steamstatic.com/apps/valve/2008/GDC2008_StylizationWithAPurpose_TF2.pdf)).
- Playtests found Medic insignia too subtle ("nearly impossible to tell medics apart"), prompting redesign ([GameDeveloper](https://gamedeveloper.com/art/in-depth-how-valve-makes-art-to-enhance-gameplay)).
- Design process: silhouettes tested in black/gray, then interior shapes solved as shadow shapes ([GameDeveloper](https://gamedeveloper.com/art/in-depth-how-valve-makes-art-to-enhance-gameplay)).

## Primitives to steal
1. **Three-layer readability (team color / class silhouette / weapon detail).** Rule: a glance answers "friend or foe", "run or attack", "what is he packing" in that order. Why: decisions happen in under a second. Not for: games where identity is hidden on purpose (Spy-like roles need a deliberate exception).
2. **Role triangle with a force-multiplier support.** Offense/Defense/Support with one class (Medic) whose power scales with teammates; Uber 8 s, 40 s fill. Why: teamplay becomes the skill. Not for: solo or 1v1 play.
3. **Performance-gated crit chance.** Base 2% scaled up to 4x by damage dealt in last 20 s, melee 15% base. Why: variance rewards players who are already engaged and keeps melee viable. Not for: competitive ranked formats where randomness is disliked (many leagues turn it off).
4. **Self-damage as mobility.** Rocket/sticky jump costs health. Why: a risk/reward verb with a huge ceiling. Not for: games without health trade-off or low-lethality enemies.
5. **Escalating telegraphed objective clock (MvM bomb buffs).** 5 s defense, +15 s regen, +15 s crits; half speed. Why: gives the team a visible deadline and a priority target. Not for: stealth/slow games.
6. **Counter-for-everything with a catch.** Tank resists 75% of minigun; Pomson drains Uber; Vaccinator is bypassed by melee. Why: no tool trivializes content. Not for: when you want power fantasies without answers.

## What the designers said
- Gabe Newell framed the goal as "the best-looking and best-playing class-based multiplayer game" ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- Robin Walker said Valve learned the more players a game has, the more value it has for each player, so Valve would keep adding free content ([Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2)).
- Valve art staff said the realistic military look clashed with gameplay where you can rocket-jump and magically heal people ([GameDeveloper](https://gamedeveloper.com/art/in-depth-how-valve-makes-art-to-enhance-gameplay)).

## Sources
Fetched and read: [Wikipedia](https://en.wikipedia.org/wiki/Team_Fortress_2) (two passes), [Classes](https://wiki.teamfortress.com/wiki/Classes), [Damage](https://wiki.teamfortress.com/wiki/Damage), [Übercharge](https://wiki.teamfortress.com/wiki/%C3%9Cbercharge), [Mann vs. Machine](https://wiki.teamfortress.com/wiki/Mann_vs._Machine), [Critical hits](https://wiki.teamfortress.com/wiki/Critical_hits), [Sentry Gun](https://wiki.teamfortress.com/wiki/Sentry_Gun), [Valve GDC08 PDF](https://cdn.fastly.steamstatic.com/apps/valve/2008/GDC2008_StylizationWithAPurpose_TF2.pdf), [GameDeveloper art](https://gamedeveloper.com/art/in-depth-how-valve-makes-art-to-enhance-gameplay), [GameDeveloper personality](https://gamedeveloper.com/game-platforms/analysis-personality-in-i-team-fortress-2-i-). Gap: no designer talk on class balance process; web search budget was exhausted so source discovery was by direct URL only.
