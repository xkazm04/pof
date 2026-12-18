# Counter-Strike (1999 mod / 2000 retail, Minh Le and Jess Cliffe, then Valve)
> Deep pass 2026-12-18. Economy numbers come in two eras: original 1.x (Wikipedia) and CS2 (counterstrikewiki, citing Valve's gamemode_competitive.cfg). (recall) = unverified memory.

## Core loop and session shape
- Round-based tactical shooter on the GoldSrc engine: Terrorists vs Counter-Terrorists, one life per round, dead players spectate until the round ends ([Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_(video_game))).
- Each round: a few seconds of buy phase in the team buy zone, then the objective. Bomb maps (de_): T plant at site A or B and defend the bomb; CT win by defuse or timeout; wiping the other team before a plant also wins. Hostage maps (cs_): CT escort to a rescue zone. Also assassination (VIP with 200 armor, 150% speed) and removed escape mode ([Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_(video_game))).
- CS:GO competitive is best-of-30 with sides swapped at halftime and money reset on the swap; Wingman is 2v2 over 16 rounds ([CSGO Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike:_Global_Offensive), [CS wiki Economy](https://counterstrikewiki.com/Economy)).
- Origin: Le started in January 1999, beta 1 on 18 June 1999 had 4 maps, 9 weapons and hostage rescue; bomb defusal arrived in beta 4; Valve acquired the project and shipped retail on 9 Nov 2000 ([Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_(video_game))).

## Abilities and player possibilities
- Verbs are few: move, shoot, buy, throw utility (flash, smoke, HE, later molotov/incendiary, decoy), plant/defuse. Build space is the buy menu, not talents; weapon slots are primary, secondary, melee, plus equipment ([Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_(video_game))).
- Each gun has a learnable recoil pattern: AK-47's first ~10 rounds follow a predictable vertical pattern; tapping, 2-3 round bursts, and spray control are separate techniques with different ranges ([Recoil](https://counterstrikewiki.com/Recoil)).
- Movement accuracy is a velocity-based inaccuracy model, not on/off. Counter-strafing (tap the opposite key as you release) cancels velocity almost instantly; rifles are hit hardest by movement, SMGs least, snipers need an instant stop ([Counter-Strafing](https://counterstrikewiki.com/Counter-Strafing)).
- Roles emerge from the economy and map, not class slots: entry, AWPer, lurker, in-game leader, support (names from [wiki index](https://counterstrikewiki.com/Main_Page)). Money pooling: a player who can afford two guns may buy one for a teammate ([Eco Round](https://counterstrikewiki.com/Eco_Round)).
- Mastery ceiling: crosshair placement, utility lineups, trade-fragging, and economy calls by the leader ([wiki index](https://counterstrikewiki.com/Main_Page)).

## Progression and balancing
- No persistent progression in the base game; the economy is the progression, reset every match.
- Original economy: start $800, $3,500 per round win, $1,500 per loss, $300 per kill, cap $16,000, teamkill penalty ([Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_(video_game))).
- CS2 economy: start $800, max $16,000, base loss payout $1,400 plus $500 per consecutive loss (so $1,400, $1,900, $2,400... derived, the page lists only base and step), win $3,250 on elimination/timer or $3,500 by bomb/defuse, plant $300 to the planter, defuse $300, T bomb planted but defused $600, default kill $300, teamkill -$300, AK-47 kill $300, AWP kill $100, knife kill $1,500 ([Economy](https://counterstrikewiki.com/Economy), [Weapons](https://counterstrikewiki.com/Weapons)).
- Prices: AK-47 $2,700 (36 damage, 77.5% armor penetration, 30 mag), M4A4 $2,900, AWP $4,750, Desert Eagle $700, Glock-18 $200 ([Weapons](https://counterstrikewiki.com/Weapons)). Lower kill award on the AWP and higher on short guns pays for risk (smaller reward for the dominant weapon).
- Catch-up: loss bonus ladder keeps losers able to buy within a few rounds; wins pay more than losses so streaks still snowball somewhat. The wiki did not state how a win resets the streak ([Economy](https://counterstrikewiki.com/Economy)).
- Eco round (save, buy cheap pistols like the $300 P250), force buy (partial), full buy: a plant yields more collective money, allowing a surprise partial buy next round ([Eco Round](https://counterstrikewiki.com/Eco_Round)).
- Matchmaking: Glicko-based skill in GO; Prime (2016, phone number) and Trust Factor (Nov 2017, hidden score) fight smurfs and cheaters; CS2 Premier replaced 18 ranks with a numeric rating and a map ban/vote ([CSGO Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike:_Global_Offensive), [CS2 Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_2)).
- Skins (Arms Deal, Aug 2013) created a monetization layer with no balance effect but a large side economy; reports estimate about US$1B loot-box revenue in 2023 ([CSGO Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike:_Global_Offensive), [CS2 Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_2)).

## Story and quest design
- None in the multiplayer. Fiction is a pair of factions and map names. The 2004 Condition Zero single-player was a long troubled build across four studios: Tour of Duty (short objective matches, weapons restricted) and a 12-mission linear Deleted Scenes mode with fixed loadouts and unique gear like fiber-optic camera and remote bombs ([Condition Zero](https://en.wikipedia.org/wiki/Counter-Strike:_Condition_Zero)).
- Lesson: the Condition Zero single-player took Rogue, Gearbox, Ritual, then Turtle Rock (from June 2003) and shipped 23 March 2004; the map count grew from 16 to 25 under Gearbox before Valve redirected the design ([Condition Zero](https://en.wikipedia.org/wiki/Counter-Strike:_Condition_Zero)). Competitive structure was the content.

## Enemy and opponent intelligence
- Opponents are human; the design problem is information, not AI. Dust II: two bomb sites reachable by CT from spawn, middle with Catwalk and doors, Long A for long range, B Tunnels for close quarters ([Dust II](https://counterstrikewiki.com/Dust_II), [Wikipedia](https://en.wikipedia.org/wiki/Dust_II)).
- Level logic: creator David Johnston wanted simplicity and balance, calling the first Dust "little more than a figure-of-eight" and adding "tactical wiggle room"; Long A reportedly exists because the engine ran out of space ([Dust II Wikipedia](https://en.wikipedia.org/wiki/Dust_II)).
- Bots: Condition Zero's Turtle Rock bot (designed by Michael Booth) changes tactics, responds to sound, switches routes, and gains attribute upgrades via reputation points; early bots got stuck and misused grenades ([Condition Zero](https://en.wikipedia.org/wiki/Counter-Strike:_Condition_Zero)).

## Feel
- Weapons chosen for realism and "had to look, sound and feel good"; Le spent roughly 40 hours on each player model; GameSpot said the guns were "viscerally fun to shoot" ([Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_(video_game))).
- Sound and visual info as game state: HUD shows money, round timer, kill feed, radar; CS2 volumetric smoke that gunfire and grenades can displace, and sub-tick input timing ([CS2 Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_2)).
- CS2 reload discards remaining magazine ammo; silent reloads exist but take longer ([CS2 Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_2)).
- Input forgiveness is deliberately low (movement inaccuracy, recoil) so the learning curve is the skill expression.

## Primitives to steal
1. **Loss-bonus ladder economy.** Base loss $1,400 plus $500 per consecutive loss, cap $16,000, kill rewards scaled by weapon class (AWP $100, knife $1,500). Why: snowball protection with a visible save/spend decision each round. Not for: games without discrete rounds or resets.
2. **One life per round.** Death means spectating until reset. Why: raises the cost of every duel and makes information (callouts, trading) the main resource. Not for: games where dead players would sit out long; keep rounds under about two minutes.
3. **Learnable recoil pattern + velocity inaccuracy.** Fixed spray pattern and counter-strafing. Why: skill is practiceable and deterministic, not random spread. Not for: casual audiences (it raises the entry barrier).
4. **Two-site symmetric objective map.** Dust II: two bombsites, long vs close lanes, simple geometry. Why: forces rotation decisions and gives a readable, balanceable structure. Not for: modes with a single focus.
5. **Condition-Zero-style reputation-scaled bots.** Bots gain attributes from player wins; respond to sound. Why: cheap adaptive difficulty. Not for: where bots must exactly teach human tactics.
6. **Tiered remake policy.** CS2 labelled maps Touchstone (layout unchanged), Upgrades, Overhauls. Why: protects learned muscle memory while refreshing visuals. Not for: games with no map-learning skill.

## What the designers said
- Johnston described the original Dust as "little more than a figure-of-eight" and said Dust II kept that core with added "tactical wiggle room" ([Wikipedia: Dust II](https://en.wikipedia.org/wiki/Dust_II)).
- Valve described Dust II as a "touchstone" map whose layout is preserved across engines ([Wikipedia: Dust II](https://en.wikipedia.org/wiki/Dust_II)).
- (Critic voices, not designers) IGN: "It's the team-based tactics that make [Counter-Strike] so fun" ([Wikipedia](https://en.wikipedia.org/wiki/Counter-Strike_(video_game))). No first-hand Le or Cliffe interview text was reachable; web search budget ran out.

## Sources
Fetched and read: [Wikipedia Counter-Strike (video game)](https://en.wikipedia.org/wiki/Counter-Strike_(video_game)) (three passes), [Wikipedia Counter-Strike](https://en.wikipedia.org/wiki/Counter-Strike), [Wikipedia CS:GO](https://en.wikipedia.org/wiki/Counter-Strike:_Global_Offensive), [Wikipedia CS2](https://en.wikipedia.org/wiki/Counter-Strike_2), [Wikipedia Condition Zero](https://en.wikipedia.org/wiki/Counter-Strike:_Condition_Zero), [Wikipedia Dust II](https://en.wikipedia.org/wiki/Dust_II), [CS wiki Economy](https://counterstrikewiki.com/Economy), [Recoil](https://counterstrikewiki.com/Recoil), [Weapons](https://counterstrikewiki.com/Weapons), [Counter-Strafing](https://counterstrikewiki.com/Counter-Strafing), [Eco Round](https://counterstrikewiki.com/Eco_Round), [Dust II wiki](https://counterstrikewiki.com/Dust_II), [wiki index](https://counterstrikewiki.com/Main_Page). Blocked: ggrecon, Liquipedia, fandom, Valve Developer Wiki.
