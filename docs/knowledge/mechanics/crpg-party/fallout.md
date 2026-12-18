# Fallout (1997, Interplay / Black Isle)
> Deep pass 2026-12-18. Links = pages read (fetch tool returns page summaries). (recall) = unverified memory. Exact combat numbers come from a reverse-engineering report of the Fallout 2 executable; Fallout 1 shares the base but verify before encoding.

## Core loop and session shape
- Real-time isometric exploration that switches to turn-based combat when enemies notice you; quests solved by talking, sneaking, stealing or fighting ([Digital Antiquarian](https://www.filfre.net/2025/01/24), [Shacknews oral history](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)).
- Frame: three acts. Find a replacement water chip in 150 in-game days; failing ends the game. The other two main quests carried an extra 500-day limit in the original release, removed in patch 1.1 (13 Nov 1997) ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_(video_game))). Main story ~25 hours, meant to be replayed in different styles (filfre).
- Design promise from Cain: every obstacle on the main arc passable by talk, sneak or fight, with later consequences; "no character build couldn't finish the game" ([PCGamesN](https://www.pcgamesn.com/fallout/making-of), Shacknews).
- Opening rat cave doubles as the combat tutorial (Shacknews).

## Abilities and player possibilities
- SPECIAL: 7 stats 1-10 (total start cap 40), 18 skills (3 tagged for a bonus), up to 2 of 16 traits (each with an upside and a downside), 48 perks (+2 armor-linked); a perk every 3 levels, 4 with the Skilled trait ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_(video_game))).
- Origin of SPECIAL: Chris Taylor's homebrew paper RPG ported in about two weeks; Cain added Luck; Fargo wanted more things to spend level-ups on, so Perks; Traits give negative and positive characteristics ([Game Developer](https://gamedeveloper.com/design/how-fallout-s-developers-created-the-game-s-s-p-e-c-i-a-l-character-system)). Implementation took 2-3 weeks, shipped ~6 months later; the engine kept hit-chance in a swappable module, which made the GURPS swap possible (same).
- Derived stats: HP = 15 + 2xEN + ST; AP = 5 + AG/2; AC = AG + armor; carry = 25 + 25xST lb; melee damage = ST - 5 (min 1); healing rate = EN/2 (min 1); Sequence = 2xPE; critical chance = LK; poison resist 5xEN; radiation resist 2xEN ([ludo.guide](https://www.ludo.guide/guide/fallout/derived-statistics)). Skill points per level = 2xINT + 5 (search snippet of wiki, unverified here).
- Verbs: aimed shots at body parts, burst fire, two quick weapon slots, unarmed kicks and punches, use skills in the world (repair, science, lockpick, steal, sneak, first aid, doctor) and in conversation ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_(video_game)), [Game Informer](https://www.gameinformer.com/FalloutOralHistory-PartI)). Fargo: "We're going to use skills not only in the environment, but also in conversation."
- Low INT lets you play a single-syllable character; dialogue changes ([filfre](https://www.filfre.net/2025/01/24)). Three starter archetypes: brawler, sneaker, diplomat (filfre).
- Companions (Ian, Tycho, Dogmeat, Katja) were added late on Fargo's directive, cannot be directly controlled, share non-recruit AI routines, and shoot you in blocked lines of fire ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_(video_game)), filfre).

## Progression and balancing
- Hit resolution (exact, from the Fallout 2 executable, same engine): RND = d100; hit if TOHIT - RND >= 0; the same roll feeds the crit check ([Fallout 2 combat algorithm PDF](https://fodev.net/files/mirrors/fo2calg.pdf)).
- Crit chance = (CRITCHANCE + trunc((TOHIT - RND)/10))% where CRITCHANCE = Luck + Finesse trait 10% + 5% per More Criticals + aimed-shot penalty; critical miss chance on a miss = trunc((RND - TOHIT)/10)% (same). Effect ladder: ROLL = d100 - 5x(LK-5); <=20 effect 0, <=50 effect 1, <=75 effect 2, <=95 effect 3, else 4; Better Criticals adds +20 to the hit table roll (same).
- Fumble tables are per weapon class: unarmed fumbles can cripple a limb, melee drops weapon or hits self, energy weapons can explode (same). Luck 1 can never roll effect 0; Luck 10 never gets effects 3 or 4.
- Pacing dials: 3-level perk cadence; the 150-day clock; the 500-day Master clock (cut for being unfun). The Digital Antiquarian author dislikes even generous time limits in such games ([filfre](https://www.filfre.net/2025/01/24)).
- Some dice rolls (e.g. lockpicking) are pre-set so reload cannot reroll ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)).
- Cost and scale: ~$3 million, ~3.5 years; team Cain alone 6 months, ~15 in 1995, ~30 in 1996; 89 Metacritic; ~600k lifetime ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_(video_game))).

## Story and quest design
- Principle: "Do what you want, so long as you can accept the consequences" (Cain, paraphrased from [PCGamesN](https://www.pcgamesn.com/fallout/making-of)). Everyone "needed flaws and positive points" (Taylor, same).
- The game notes what you do: if you kill someone and save, an NPC who finds the body can link it to you; Cain: "We saw you do that, and the game's going to react to it" ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)).
- Karma and reputation points from quest outcomes shift NPC reactions and the ending slides (Wikipedia). The ending movie varies with choices (filfre).
- A diplomat can talk the main villain into giving up with no combat (filfre). Junktown sheriff vs gangster was Taylor's favourite quest (Shacknews).
- A QA report that dynamite could be placed on children led to a supported mechanic: timers on explosives and reverse pickpocketing, which became a quest basis ([PCGamesN](https://www.pcgamesn.com/fallout/making-of)). Players killing Gizmo and his guard forced new animations and a moved quest item (Shacknews): systemic player freedom forces authored fallbacks.
- Tone: "dark and silly" (Cain on Boyarsky's darkness), 1950s retro-future, R-rated Warner Bros. cartoon deaths ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2), [Game Informer](https://www.gameinformer.com/FalloutOralHistory-PartI)).

## Enemy and opponent intelligence
- Enemy and companion behaviour is data-driven AI packets. Flee thresholds as % HP lost: coward 0, finger_hurts 25, bleeding 40, not_feeling_good 60, tourniquet 75, never 100; `min_to_hit` gate: attack only if hit chance >= N; chem policy: stims when HP < 60% or < 30%, combat drugs every 3rd turn at 25% (sometimes) or 75% (anytime); distance modes: stay_close (return within 5 hexes), charge, snipe (move away from targets closer than 10 hexes), on_your_own; area-attack safety levels from always to be_absolutely_sure; weapon priority ladders like ranged_over_melee ([fodev ai.txt reference](https://fodev.net/files/fo2/ai_txt.html)). That is Fallout 2's format; Fallout 1 is simpler (recall).
- Threat comes from burst fire and criticals, not scaling HP: low-HP characters can die to a lucky burst ([Fallout 2 combat PDF](https://fodev.net/files/mirrors/fo2calg.pdf) for crits; burst danger (recall)).
- Sequence (2xPE) decides who acts first, so perception shapes the enemy turn order.

## Feel
- Death animations keyed to damage type (bullet, fire, plasma, electrify); Taylor proposed Bloody Mess for the brutal death on any kill ([Game Informer](https://www.gameinformer.com/FalloutOralHistory-PartI)).
- Camera: oblique ("60/90 angle, trimetric") pulled back near-infinity then zoomed (Shacknews). Interface was meant to look like in-world objects (manual as a Vault dweller's survival guide) ([Game Developer](https://gamedeveloper.com/design/how-fallout-s-developers-created-the-game-s-s-p-e-c-i-a-l-character-system)).
- UI rough edges named by a reviewer: clumsy turn-mode transitions near perception range, caps move 999 at a time, new items go to list bottom, important green text easy to miss ([filfre](https://www.filfre.net/2025/01/24)).
- Vault Boy cards make each skill/trait legible and funny (Game Developer).

## Primitives to steal
1. **Trait = deliberate negative + positive pair** - 16 traits, pick up to 2; e.g. Finesse gives +10% crit chance at a damage cost (recall for the cost). Why: choices have identity because they cost something. Not when every option should be strictly positive.
2. **Crit/fumble from the same d100** - the margin (TOHIT-RND)/10 raises crit chance; a bad miss margin raises fumble chance; Luck shifts the table. Why: one roll, two outcomes, no extra RNG. Not for games that want crits to be flat and predictable.
3. **Per-weapon-class fumble tables** - five effect tiers per class, with class-specific effects (energy weapons explode, melee hits self). Why: failure is characterful. Not when failure must never lose agency.
4. **AI packet as data row** - fields: flee threshold %, min hit chance, distance mode, chem policy, weapon priority, area-attack safety. Why: authoring enemy temperaments without code. Not as a substitute for scripted bosses.
5. **Three archetype templates (brawl / sneak / talk) guaranteed a path** - Cain's "no build can't finish". Why: make build identity safe. Not when resources can't afford multiple routes per beat.
6. **Pre-set rolls to stop reroll** - fixed outcome per lock to defeat save-scum. Why: protects tension. Not when the reroll is part of the fun.

## What the designers said
- Cain: "We made this game for each other" and "We were a B-tier side project at Interplay" ([Game Informer](https://www.gameinformer.com/FalloutOralHistory-PartI)).
- Boyarsky said SPECIAL "was way better for a computer game than trying to make a really faithful GURPS adaptation" (as relayed in search summary; see [Game Developer](https://gamedeveloper.com/design/how-fallout-s-developers-created-the-game-s-s-p-e-c-i-a-l-character-system)).
- Cain: Leonard's dark and I'm silly, "so we made Fallout dark and silly" ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)).

## Sources
[Wikipedia](https://en.wikipedia.org/wiki/Fallout_(video_game)); [Game Developer SPECIAL](https://gamedeveloper.com/design/how-fallout-s-developers-created-the-game-s-s-p-e-c-i-a-l-character-system); [Game Developer almost didn't ship](https://gamedeveloper.com/design/how-i-fallout-i-almost-didn-t-ship-with-its-key-special-system); [Game Informer oral history](https://www.gameinformer.com/FalloutOralHistory-PartI); [Shacknews oral history](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2); [PCGamesN making of](https://www.pcgamesn.com/fallout/making-of); [Digital Antiquarian](https://www.filfre.net/2025/01/24); [ludo.guide derived stats](https://www.ludo.guide/guide/fallout/derived-statistics); [FO2 combat algorithm PDF](https://fodev.net/files/mirrors/fo2calg.pdf); [fodev AI.txt](https://fodev.net/files/fo2/ai_txt.html).
