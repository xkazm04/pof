# XCOM: Enemy Unknown (2012, Firaxis)
> Deep pass 2026-12-18. (recall) = unverified memory. Sources are listed at the bottom; short tags: [PM] postmortem, [JS] Solomon randomness interview, [AN] design analysis, [WP] Wikipedia, [UFO-C/P/D] ufopaedia Cover/Panic/Difficulty pages.

## Core loop and session shape
- Two interlocking layers: a Geoscape/"ant farm" base (research, manufacturing, construction, satellites) and squad missions on hand-built maps ([PM](https://www.gamedeveloper.com/design/classic-postmortem-i-xcom-enemy-unknown-i-which-turns-5-today), [WP](https://en.wikipedia.org/wiki/XCOM:_Enemy_Unknown)).
- Squad 1-6 soldiers (starts at 4, upgradable to 6); the cap was chosen so each decision matters and group tactics emerge ([PM], [AN](https://www.gamedeveloper.com/design/overwatching-an-analysis-of-x-com-enemy-unknown)).
- Playtests set the target: battles average about 20 minutes, never over 50 on the longest missions ([PM]).
- Most campaign maps are chosen at random from a handcrafted set and aliens are randomly placed on them; the team beat its 70-unique-map goal (the analysis counts about 80) ([WP], [PM], [AN]).
- Fog of war: aliens stay hidden until a soldier has line of sight and range; you may abandon a mission ([WP]).
- Pillars from the start: permadeath, destructible environments, turn-based combat. Procedural maps were rejected early for time and UE3 limits ([WP]).
- Tutorial: optional, about 90 minutes, peels systems back one layer at a time ([PM]).

## Abilities and player possibilities
- Verbs: two actions per turn (move, dash, fire, reload, overwatch, heal, grenade, special); firing or a long dash ends the turn ([WP], [AN]).
- Build space is narrow on purpose: four classes (Assault, Support, Heavy, Sniper), assigned at first promotion; each later rank offers a pick of two perks (one at Squaddie and Major) ([WP], [AN]). Class is random and cannot be changed ([WP]).
- Resources are positional, not numeric: cover, flank angles, height, ammo, grenades slots (one grenade per belt, unlimited clips - the analysis calls these slot rules arbitrary) ([AN]).
- Risk/reward: advancing reveals pods that then get a free move; holding back wastes turns against a timing-sensitive panic layer. Explosives destroy cover, so aggression changes the board.
- Mastery ceiling lives in pod management (see Enemy section) and in strategic economy (engineers gate laser rifles at 12 engineers) ([AN]).
- Critique: troops do not close the stat gap with cover over time, so late snipers face the same full-cover penalty as early ones ([AN]).

## Progression and balancing
- Cover: low cover -20% enemy hit chance, high cover -40%; only when adjacent and the edge divides you from the shooter; flanked units lose cover (icon turns yellow); no cover gives enemies +50% crit chance ([UFO-C](https://www.ufopaedia.org/index.php/Cover_(EU2012))).
- Hardened enemies (Berserkers, Chryssalids, Cyberdiscs in disc form, Sectopods, SHIVs, Drones, Ethereals) have 60% crit defence ([UFO-C]).
- Cover destruction per missed or hit shot (environment damage): pistol 10, assault rifle 20, sniper 30, shotgun 40, SMG 60, SHIV minigun 80, laser/plasma 125, grenade 250, rocket 500 ([UFO-C]).
- Difficulty is stat-driven ([UFO-D](https://www.ufopaedia.org/index.php/Difficulty_(EU2012))):
  - Soldier HP: Easy 6, Normal 5, Classic 4, Impossible 3.
  - Player aim: Easy/Normal get 120% of displayed chance with few soldiers (exactly 4 on Easy, 4 or fewer on Normal) plus streak-based bonuses; Classic/Impossible none.
  - Alien aim: Classic/Impossible ranged aliens +10 aim; Impossible Outsiders and Muton Elites +20.
  - First mission: 2 pods/4 aliens (Easy/Normal), 3 pods/6 (Classic), 3 pods/8 (Impossible). Max aliens engaging at once is capped at 5 on Easy/Normal, uncapped above.
  - Starting global panic: 0/0/8/16. Starting funds in North America: 465 / 375 / 300 / 275.
- Panic: each of 16 countries has panic 1-5; an unstopped abduction adds +2 (+3 Impossible) and +1 to the continent; a failed Terror mission removes the country and adds +2 to the continent; game over when 8 countries leave; satellites give -2 and monthly further reduction chances (at panic 5: 100% Easy/Normal, 50% Classic/Impossible) ([UFO-P](https://www.ufopaedia.org/index.php/Panic_(EU2012)), [WP]).
- Funding is "too low" if you try to win without killing aliens, per one critic; engineer count and satellite placement are rigid ([AN]).
- Displayed odds are not the real odds: an "85%" shot is often closer to 95% in reality; lower difficulties tilt hit chances toward the player ([JS](https://www.gamedeveloper.com/design/jake-solomon-explains-the-careful-use-of-randomness-in-i-xcom-2-i-)).

## Story and quest design
- No authored branching plot: the "story" is the council of 16 nations and the monthly panic ledger; every mission type (UFO crash, abduction, terror, council mission) is a choice about which country to save ([WP], [UFO-P]).
- Because nations leave permanently and funding falls, the player makes a triage decision with irreversible consequences - the narrative is a spreadsheet you can feel.
- Soldiers earn emergent stories via permadeath, promotions and customization rather than authored arcs ([WP], [PM]).
- The strategy layer was a turn-based card system that stagnated mid-production, then was reworked through daily design meetings; lesson recorded by the team: lock high-risk systems earlier ([PM]).
- Missions: eliminate all, rescue civilians, or extract; abductions come in tiers (Moderate/Difficult/Very Difficult = 6/8/10 aliens, Impossible 8/10/12) ([UFO-D]).

## Enemy and opponent intelligence
- Architecture (GDC 2013, Alex Cheng): utility scoring. The AI scores every reachable tile (flank, proximity to targets, number of targets, cover, visibility) and moves to the best; then scores each available ability and picks at random weighted toward the top ([MCV](https://www.mcvuk.com/gdc-13-inside-x-coms-hidden-movement/), [GameBusiness.jp](https://www.gamebusiness.jp/article/2013/04/01/7776.html)).
- Personality comes from per-species biases, not separate code: melee ignores cover and closes in; elites (Sectopod) ignore cover to maximize damage; Ethereals stay back behind a Muton bodyguard and use psionics ([MCV]).
- PC Gamer's recap adds inputs like proximity to other aliens so they do not grenade each other (via search snippet; full page truncated) ([PC Gamer](https://www.pcgamer.com/gdc-2013-the-ai-tricks-behind-xcom-assassins-creed-3-and-warframe)).
- Pod rule: aliens do nothing until revealed, then get a free move even if already walking toward you; critics say this plus cover rules make AI and player "play two different games" ([AN], [WP]).
- Species design is role-first: Muton Blood Call buffs allies, Cyberdisc is tough closed and vulnerable when unfolded, Thin Man leaps and spits poison, Sectoid is the first psionic ([GameInformer](https://gameinformer.com/b/features/archive/2012/01/18/alien-breeds-the-evolution-of-xcom-s-enemies.aspx)).
- Proposed fixes by the analyst (not shipped): cumulative accuracy for not moving, covering/suppressing fire usable by both sides ([AN]).

## Feel
- Cover shield icons (half, full, yellow when flanked) put the key number on screen before commitment ([AN], [WP]).
- Designer rule: players perceive probability emotionally; "an 85% reads as almost certain" so odds are tuned to avoid streaks of missed 85%s ([JS]).
- Sightlines from every unit were removed after months because they were unreadable; 3D fog clouds were dropped for performance ([PM]).
- Gamepad parity forced all commands to work on controller; console optimization was a constant fight ([PM]).
- The Skyranger deploy sequence and destructible cover keep the first moments cinematic; short battles (about 20 min) protect pacing ([PM]).

## Primitives to steal
1. **Two-action budget, attack ends turn.** Rule: each unit has 2 actions; firing consumes the rest. Why: a hard readable budget turns each turn into position-vs-damage. Not for: games with many small actions per turn.
2. **Two-tier cover with flank override.** Rule: -20% / -40% hit chance, flanks cancel it, no cover = +50% crit chance. Why: one number per tile teaches positioning without reading the manual; flanks force movement. Not for: real-time play where tile adjacency is invisible.
3. **Displayed-versus-true odds ("emotional rounding").** Rule: show the honest-looking number but shade true odds on easier tiers and streak-break. Why: stops punitive miss runs. Not for: PvP or anything promising fairness; disclose it if you use it.
4. **Utility-scored tile AI with species biases.** Rule: score tiles (flank, proximity, cover, visibility) and abilities; weighted-random pick; each species is a bias vector. Why: distinct personalities from one system, cheap to extend. Not for: puzzle games that need deterministic telegraphs.
5. **Panic ledger (country-level doomsday).** Rule: 16 regions, panic 1-5, lose at 8 departures, per-incident panic deltas by difficulty. Why: forces triage and makes losses permanent. Not for: games where players may never choose to ignore content.
6. **Pod activation.** Rule: groups sleep until seen, then move freely once. Why: legible, bounded encounters. Not for: games where fairness symmetry matters (the analyst's main complaint).

## What the designers said
- Jake Solomon on randomness: removing bad variance also removes the highs ("if you shave off the lows, you're shaving off the highs") and displayed percentages are felt, not computed ([JS](https://www.gamedeveloper.com/design/jake-solomon-explains-the-careful-use-of-randomness-in-i-xcom-2-i-)).
- Firaxis team mantra: "Find the Fun"; and they admit design kept changing into post-production, so high-risk systems should have been locked sooner ([PM](https://www.gamedeveloper.com/design/classic-postmortem-i-xcom-enemy-unknown-i-which-turns-5-today)).
- Alex Cheng (AI): the aim was to keep the feel of the original while making every alien type behave distinctly ([GameBusiness.jp](https://www.gamebusiness.jp/article/2013/04/01/7776.html)).

## Sources
- https://www.gamedeveloper.com/design/classic-postmortem-i-xcom-enemy-unknown-i-which-turns-5-today
- https://www.gamedeveloper.com/design/jake-solomon-explains-the-careful-use-of-randomness-in-i-xcom-2-i-
- https://www.gamedeveloper.com/design/overwatching-an-analysis-of-x-com-enemy-unknown
- https://www.mcvuk.com/gdc-13-inside-x-coms-hidden-movement/
- https://www.gamebusiness.jp/article/2013/04/01/7776.html
- https://www.pcgamer.com/gdc-2013-the-ai-tricks-behind-xcom-assassins-creed-3-and-warframe (truncated)
- https://gameinformer.com/b/features/archive/2012/01/18/alien-breeds-the-evolution-of-xcom-s-enemies.aspx
- https://en.wikipedia.org/wiki/XCOM:_Enemy_Unknown
- https://www.ufopaedia.org/index.php/Cover_(EU2012), /Panic_(EU2012), /Difficulty_(EU2012)
- Not reached (timeouts): ufopaedia Chance to Hit, Overwatch pages; so overwatch and base aim numbers are omitted.
