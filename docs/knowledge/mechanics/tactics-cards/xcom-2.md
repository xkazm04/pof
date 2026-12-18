# XCOM 2 (2016, Firaxis)
> Deep pass 2026-12-18. (recall) = unverified memory. Tags: [WP] https://en.wikipedia.org/wiki/XCOM_2, [WOTC] https://en.wikipedia.org/wiki/XCOM_2:_War_of_the_Chosen, [CON] ufopaedia Concealment, [DIF] ufopaedia Difficulty, [AVA] ufopaedia Avatar Project, [DE] ufopaedia Dark Events, [JS] Solomon randomness interview.

## Core loop and session shape
- Guerrilla war from a mobile base (the Avenger) in 2035, 20 years after Enemy Unknown; the player is the resistance, not the defender ([WP](https://en.wikipedia.org/wiki/XCOM_2)).
- Strategy layer: scan for missions and resources, research, build facilities, manage soldiers; tactical layer: squad missions that start concealed, many with a turn limit ([WP]).
- Time-sensitive objectives were added specifically to push players toward offence; play-testers had found the early forgiving version too simple, so the team scrapped it late in development ([WP]).
- Maps are procedural: hand-designed "plots" with randomly generated holes sized for "parcels" (objects or destructible buildings); side missions, enemy placement and reinforcements are randomized too. Enemy Unknown dropped procedural generation as buggy and out of tone ([WP]).
- Release slipped from Nov 2015 to Feb 2016; PC first (allowed procedural levels), consoles Sep 2016 ([WP]).
- Ironman overwrites the save on every action ([WP]).

## Abilities and player possibilities
- Verbs: move, shoot, reload, overwatch, hunker down, hack mechanical enemies and turrets, carry wounded soldiers to extraction, recover bodies for gear, medkit to stabilize bleeding-out soldiers ([WP]).
- Classes: Ranger (melee + shooting), Grenadier (launcher, destroys cover), Specialist (medic, drone, hacking), Sharpshooter (sniper), Psi Operative (late-game); a sixth class via the "Shen's Last Gift" DLC ([WP]). Abilities come from a skill tree per rank (recall: soldier ranks Squaddie to Colonel, two choices per rank).
- Concealment turns the opening of every mission into a planning puzzle: place soldiers in good cover, put all but one on overwatch, take the first shot with the last. Shots from concealment have no overwatch aim penalty, can crit because targets are not in cover; Sharpshooter Kill Zone and Grenadier Saturation Fire gain aim/crit against exposed enemies ([CON](https://www.ufopaedia.org/index.php/Concealment_(XCOM2))).
- What breaks concealment: attacking, moving too near an enemy or civilian, a patrolling enemy flanking you (it also gets a free shot), running through windows or doors; a failed hack reveals the squad ([CON]).
- Ranger Phantom keeps one soldier concealed after the squad is revealed; Conceal re-enters stealth once per mission ([CON]).
- Hacking mixes risk and reward: enemies have reduced Hack Defense while the squad is undetected ([CON]).
- War of the Chosen adds Bonds (paired soldiers unlock abilities when deployed together; if one dies the partner may go berserk or panic and flee) ([WOTC](https://en.wikipedia.org/wiki/XCOM_2:_War_of_the_Chosen)).
- Mastery ceiling: ambush set-ups plus turn-limit pressure; full stealth is effectively impossible because objectives are guarded or must be cleared ([CON]).

## Progression and balancing
- Four difficulties: Rookie, Veteran, Commander, Legend ([WP]). Per [DIF](https://www.ufopaedia.org/index.php/Difficulty_(XCOM2)):
  - Max engaged enemies: 4 / 6 / 6 / no limit.
  - Intel to contact a region: 30 / 30 / 40 / 80.
  - Hidden aim assist: significant / some / minor / none.
  - Rookie HP: 6 / 5 / 4 / 4; Muton HP: 8 / 8 / 9 / 11.
  - Legend: pricier facilities, much slower research, mimic beacons need 3 faceless corpses (not 2), Sectopods arrive in October rather than August.
- Hidden odds philosophy: the displayed percentage must "match the player's psychological feeling"; lower difficulties silently tilt hit chances to the player; an 85% shot may be near 95% in truth ([JS](https://www.gamedeveloper.com/design/jake-solomon-explains-the-careful-use-of-randomness-in-i-xcom-2-i-), [WP]).
- Avatar Project (doomsday clock): a 12-block bar; alien progress fills blocks, XCOM sabotage drains them. When all 12 fill, a countdown replaces the bar and reaching zero ends the game ([AVA](https://www.ufopaedia.org/index.php/Avatar_Project_(XCOM2))).
  - Reductions: Blacksite vial -1 block, Forge stasis suit -2, Skulljack an officer and kill the Codex -1, Psionic Gate -2, Skulljack a Codex and kill the Avatar -3, covert mission -2 (WotC).
  - Destroying an alien facility removes all progress it supplied.
- Dark Events: ADVENT runs 3 per month (2 at game start); most last about a month; one per cycle is usually Hidden (20-30 Intel to reveal); a Guerrilla Operation can prevent one; base game has 15 events ([DE](https://www.ufopaedia.org/index.php/Dark_Events_(XCOM2))). Solomon admits random overlap produced "very scary moments" that were hard to tune ([JS]).
- Reception: PC Metacritic 88, over 500,000 Steam copies the first week; WotC scored 93 on PS4 ([WP], [WOTC]).

## Story and quest design
- Premise flips the first game: the aliens won, XCOM is a resistance. The setting was chosen after the team changed the classes and added stealth, because guerrilla fiction suited squad play ([WP]).
- Story is delivered via strategic goals: assault facilities, sabotage the Avatar Project, steal items; story missions are the Avatar-reduction plots listed above ([AVA]).
- Trade-offs sit in the strategy layer: a resource side mission may let the Avatar Project advance ([WP]).
- Emergent narrative: deep soldier customization (named, voiced, dressed soldiers) is the lever to make deaths hurt; WotC deepens it with Bonds and three rebel factions with six Star Trek: TNG voice actors ([WP], [WOTC]).
- Art direction drew on films: They Live, Elysium, Oblivion, Blade Runner ([WP]).

## Enemy and opponent intelligence
- Opening pressure: pods patrol while you are concealed; staying outside a pod's movement range usually avoids detection on its next move ([CON]). Dark Event Vigilance widens their alertness radius while concealed ([CON]).
- Once revealed, ADVENT behaves like Enemy Unknown's utility-scored AI (recall: tile scoring from flank, cover, proximity; see the xcom-enemy-unknown file, which cites the GDC 2013 talk). No XCOM 2-specific AI source was reached.
- Turn limits act as the "enemy": reinforcements and timed objectives (recall: reinforcement flare countdowns) punish turtling; the design goal was to end the Enemy Unknown habit of overwatch-creeping ([WP]).
- WotC Chosen are persistent adversaries: Assassin (stealth, melee), Hunter (tracking long-range rifle), Warlock (psionic mind control of several units); they gain abilities over time, return after being beaten, and can attack the Avenger until their base is destroyed ([WOTC]). The Lost are a third faction attacking both sides ([WOTC]).
- Difficulty AI is mostly stat/limits: engagement caps and aim assist (see table), not smarter behaviour ([DIF]).

## Feel
- UI shows each shot's hit chance and expected health loss; cover icons show the key information before commitment ([WP]).
- Reviewers called difficulty brutal; some found it fair, others found early missions and the AI sometimes unfair ([WP]). The team wanted triumph to feel "truly powerful" (Garth DeAngelis) ([WP]).
- Ambush payoff is the signature feel: a four-soldier synchronized first strike from concealment, then the plan breaks and improvisation begins.
- Wounded soldiers can be carried; bodies recovered; losses are tangible ([WP]).

## Primitives to steal
1. **Concealment opener.** Rule: start hidden; patrol ranges define safe tiles; the first attack grants no-penalty overwatch shots, crits against exposed units; breaking stealth reveals everyone. Why: gives the player one planned, controlled strike before chaos. Not for: games without line-of-sight and a readable patrol radius.
2. **Turn-limited missions.** Rule: put a turn counter on most objectives. Why: kills turtling; forces risk-taking. Not for: learning-phase levels (timers punish exploration).
3. **Block-bar doomsday clock with counterplay.** Rule: 12 blocks fill over time, discrete sabotage missions drain 1-3 blocks each, a final countdown only after full. Why: the clock is visible, partially reversible and creates mission choice. Not for: games where strategic time is not already a player resource.
4. **Dark Event stack with a hidden slot.** Rule: 3 per month, one hidden, 20-30 Intel to reveal, a counter-operation cancels one. Why: variety and pressure with agency. Cap stacking, since overlapping events caused hard-to-tune spikes ([JS]).
5. **Plot-and-parcel level assembly.** Rule: hand-built plots with sized holes filled by hand-built parcels, random combination. Why: variety from authored pieces without full procedural risk. Not for: tightly authored set pieces.
6. **Bond pairs.** Rule: pairing unlocks shared abilities; one death causes berserk or panic in the partner. Why: attachment as a mechanic. Not for: rosters with heavy rotation.

## What the designers said
- Jake Solomon: the process is "gameplay driven"; and the displayed hit-chance should match the player's psychological feeling about the number ([WP](https://en.wikipedia.org/wiki/XCOM_2)).
- Solomon on spikes: shaving off the lows of randomness also shaves the highs ([JS](https://www.gamedeveloper.com/design/jake-solomon-explains-the-careful-use-of-randomness-in-i-xcom-2-i-)).
- Garth DeAngelis: the team wanted the game to be "brutally challenging" so success feels powerful ([WP]).

## Sources
- https://en.wikipedia.org/wiki/XCOM_2
- https://en.wikipedia.org/wiki/XCOM_2:_War_of_the_Chosen
- https://www.gamedeveloper.com/design/jake-solomon-explains-the-careful-use-of-randomness-in-i-xcom-2-i-
- https://www.ufopaedia.org/index.php/Concealment_(XCOM2)
- https://www.ufopaedia.org/index.php/Difficulty_(XCOM2)
- https://www.ufopaedia.org/index.php/Avatar_Project_(XCOM2)
- https://www.ufopaedia.org/index.php/Dark_Events_(XCOM2)
- Failed/not reached: gamedeveloper procedural levels article (wrong URL), several ufopaedia pages (404/timeout); the web search budget was exhausted, so no XCOM 2 AI or GDC talk source was found.
