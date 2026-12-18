# RimWorld (2018, Ludeon Studios)

## Core loop and session shape
- Colony sim framed as a "story generator": keep a colony of pawns alive against randomly generated environmental and internal events; pawns are not directly controlled, they follow a priority system, and players draft them for combat [Wikipedia](https://en.wikipedia.org/wiki/RimWorld).
- Day shape: set work priorities and build, an event fires (raid, trader, disease, mental break), pause and draft for combat, recover, research [Wikipedia]. Pause-and-plan is the control model.
- Ending: build a spaceship and survive a 15-day startup; each DLC adds its own ending [Wikipedia]. Commitment mode (one save, no reload) vs reload anytime is chosen at creation; the colony ends only when everyone dies [RimWorld wiki, AI Storytellers](https://rimworldwiki.com/wiki/AI_Storytellers).
- Origin: Tynan Sylvester (ex-Irrational, BioShock Infinite) built it as prototype number 7 after six failed prototypes; it combined wall building from Wizard Academy and autonomous crew from Starship Architect, with a three-week direct-control combat from "Revolutionaries" [Inven Global](https://www.invenglobal.com/articles/28382/building-rimworld-on-the-seventh-attempt-after-six-failures). Kickstarter raised CA$268,132 in 30 days in 2013; 1.0 shipped 17 Oct 2018 [Wikipedia].

## Abilities and player possibilities
- Verbs: set work priorities, zone, build and wall, farm, hunt, tame, craft, research, trade, run caravans, draft and fight, treat injuries, manage drugs and moods [Wikipedia].
- Work priority grid: standard mode (checks) or manual mode 1 (highest) to 4 (lowest); all available work at one priority finishes before the next starts, which makes hauling at 1 a trap; passion flames and skill colours show who is good [RimWorld wiki, Work](https://rimworldwiki.com/wiki/Work).
- Delegation instead of control: colonists' moods, personalities and injuries decide how or whether tasks get done; the player cannot directly control emotion [Game Developer, Brouard](https://gamedeveloper.com/design/rimworld-dwarf-fortress-and-procedurally-generated-story-telling).
- Combat toolkit: cover (walls block about 75% of bullets), melee blocks at doorways with about three colonists limiting enemies to one attacker, turrets, traps, killboxes [RimWorld wiki, Combat](https://rimworldwiki.com/wiki/Combat).
- Weapons: accuracy defined at Touch (3), Short (12), Medium (25), Long (40) tiles, linear in between; misses scatter 1 tile at 100% accuracy up to 10 tiles at 2%; a stray shot has 50% chance to hit nothing [Combat]. Armour penetration subtracts from armour rating; stopping power staggers pawns at or below its body size, 1/6 speed for about 1.58 s [Combat].
- Body part HP: brain 10, heart 15, torso 40 [Combat]; pain shock is the main way pawns go down.
- Mastery ceiling: killbox geometry, mood engineering (rooms, drugs, joy), wealth management, DLC systems (ideology, biotech, anomaly).

## Progression and balancing
- Threat points: storyteller wealth = items + creatures + 0.5 x buildings. Wealth to points: 0 and 14,000 -> 0; 400,000 -> 2,400; 700,000 -> 3,600; 1,000,000 -> 4,200. Pawn points: 15 up to 10k wealth, 140 at 400k, 200 at 1M [RimWorld wiki, Wealth](https://rimworldwiki.com/wiki/Wealth). Raiders are "bought" by spending raid points against each raider's combat power (Villager 30, Pirate gunner 65, Berserker chief 85; a scyther costs 150) [Wealth; [Raid](https://rimworldwiki.com/wiki/Raid)]. Loot value stops increasing after 4,000 points [Raid].
- Difficulty is a threat-scale multiplier: Peaceful 10%, Community builder 30%, Adventure story 60%, Strive to survive 100%, Blood and dust 155%, Losing is fun 220% (range 0-500%) [AI Storytellers].
- Difficulty presets also change economy and mood: harvest yield 120/120/100/100/95/80%, colonist mood offset +10/+10/+5/0/-5/-10, trade price penalty 0 to 20% [AI Storytellers].
- Adaptation: growth rate 0/25/75/100/100/100% and "impact" 100/100/100/90/70/40% (the game adapts to how often you lose colonists); optional wealth-independent mode ramps threat over 1-20 years, default 12 [AI Storytellers].
- Mood: scale 0-100; minor break below 35% (mean time 4 days), major below 20% (0.8 days), extreme below 5% (0.5 days); base mood by difficulty 42/42/37/32/27/22; the bar rises up to 12/hour and falls up to 8/hour [Mood](https://rimworldwiki.com/wiki/Mood), [Mental break](https://rimworldwiki.com/wiki/Mental_break).
- Break severity ladder: minor (food binge, sad wander, insulting spree) is mostly harmless; extreme (berserk, murderous rage, run wild, catatonic breakdown 40 h to 5 days) can wipe a colony; "given up and leaving" has commonality 0 with 7 or fewer colonists, 1.0 at 12+ [Mental break].
- New-colonist events fade with population: factor 8.0 at 0 colonists, 2.0 at 1, 1.0 at 5, 0.4 at 9, 0.0 at 12, -1.0 at 20 [AI Storytellers]. Brake on snowballing and safety net when small.

## Story and quest design
- Design stance: "RimWorld is designed at every level to generate story"; a mechanic earns its place only if it creates dramatic situations (a deep crop system is fun but produces no stories) [dtf.ru summary of Sylvester's talk](https://dtf.ru/50980-kak-sozdat-generator-istorii-sovety-avtora-rimworld), [GDC Vault abstract](https://gdcvault.com/play/1024686/-RimWorld-Contrarian-Ridiculous-and).
- Three pillars: set story framework (traits, backstories fixed per run), NPC semi-control, event system with three storytellers [Game Developer, Brouard].
- Spiralling chains: a rescue leads to ambush, starvation, a death, a rampage, breakdowns, a heatwave; consequences trigger further events [Brouard].
- Failure continues the story: even a wiped-out colony can leave a survivor who goes for revenge or a fresh start; "The process of losing is very dramatic, and I want to drag it out because drama is good" [dtf.ru; [Game Developer, flesh-out](https://gamedeveloper.com/design/how-i-rimworld-i-fleshes-out-the-i-dwarf-fortress-i-formula)].
- Apophenia: minimal graphics let players invent faces and motives; long-term consequences (a botched amputation changes a relationship) and ambiguous feedback create implied meaning [Brouard; dtf.ru].
- Ellipsis: expeditions become a moving dot, so ambushes stay unseen and suspenseful; relationships change off-screen and surface in crises [Brouard].
- Authored layer: quests from factions and DLC endings (Royalty, Ideology, Anomaly, Odyssey) [Wikipedia].

## Enemy and opponent intelligence
- Storyteller as director: event frequency and type depend on colony wealth, colonist and animal counts, recent deaths or severe wounds, and time since the last major event [AI Storytellers].
- Cassandra schedule: first a mad animal, then one raider on day 5 hour 15; major threats start day 11 with a 4.6-day on phase, 6-day off phase, cycle 10.6 days; 50% chance of 1 threat and 50% of 2 per phase; at least 1.9 days apart; about 8.5 major threats per year; minor events mean 4.8 days [Cassandra Classic](https://rimworldwiki.com/wiki/Cassandra_Classic). Phoebe has long gaps; Randy is pure random with a minimum incident chance factor of 0.20 vs 0.05 [AI Storytellers].
- Raid strategies include immediate attack, drop pods, sappers, breachers, siege, ambush, multiple groups, emerging from water, and weapon-themed raids (melee rush, sniper party, explosives) [Raid]. Human raiders attack until end conditions are met, mechanoids indefinitely; surviving raiders may return [Raid; [Raider](https://rimworldwiki.com/wiki/Raider)].
- Designer choices that matter: raiders originally tried to kill everyone; Sylvester made winners steal, kidnap and leave, and the storyteller eases off as population drops, so decline "hurts but does not kill" [Game Developer, flesh-out; dtf.ru].
- Raiders with grenades avoid their own faction's grenades; rocket users avoid friendly fire [Raider].

## Feel
- Schematic art is deliberate: "food for imagination"; "RimWorld is also abstract, but it shows enough that it constrains the imagination a little bit" [dtf.ru; Game Developer flesh-out].
- Overlapping long-lasting incidents (toxic fallout for days, sieges, fires that spread slowly) interact: a trader arrives during a siege [Game Developer flesh-out].
- Mood bar and thought lists make the cause of every mood readable; pause and speed 1-3 give control of tempo (speed control per Wikipedia gameplay description of tasks and priorities).
- Prototype lesson on input density: combat tempo dragged when too many commands were needed (cf. FTL, Slay the Spire) [Inven Global].

## Primitives to steal
- **Wealth-Scaled Threat Points.** Raid budget = piecewise function of wealth (14k -> 0; 400k -> 2,400; 1M -> 4,200) plus colonists, times a difficulty multiplier; enemies are bought from the budget by combat power [Wealth; Raid]. Stops hoarding from outrunning defence. Show the formula or players feel cheated.
- **Storyteller Cycle Director.** Fixed on/off windows (4.6 days on, 6 off) with 1-2 threats, minimum spacing 1.9 days, plus a minor-event timer [Cassandra Classic]. Pacing by data, swappable personalities. Not for authored beat structure.
- **Population-Fading Gift Events.** Positive events (wanderer joins) fade as colony size grows: 8.0 at 0 colonists to 0 at 12 [AI Storytellers]. Gentle catch-up and cap.
- **Graduated Mental Breaks.** Three thresholds (35/20/5%) with escalating break tables and mean times (4 / 0.8 / 0.5 days) [Mental break]. Failure is a sequence of recoverable incidents, not a cliff. Needs readable mood causes.
- **Adaptation Dial.** Difficulty softens its impact as you lose people (impact 100% down to 40%) [AI Storytellers]. Prevents death spirals; do not hide it in competitive modes.
- **Hurt-Not-Kill Raiders.** Winning enemies loot and leave [Game Developer flesh-out]. Preserves a recoverable story; avoid for permadeath-purist audiences.
- **Priority Grid Delegation.** 4-level work priority per pawn per task, with all work at one priority done first [Work]. Verb becomes system design. Trap: unintuitive ordering needs a tooltip.

## What the designers said
- Tynan Sylvester: "The game tries to hurt but not kill the colony" and raiders who win steal or kidnap then leave [Game Developer](https://gamedeveloper.com/design/how-i-rimworld-i-fleshes-out-the-i-dwarf-fortress-i-formula).
- Sylvester (via a Russian summary of his talk): design for emotions beyond suspense, triumph and defeat; a story where the protagonist succeeds exactly in line with their skill is the opposite of a good one [dtf.ru](https://dtf.ru/50980-kak-sozdat-generator-istorii-sovety-avtora-rimworld).
- Sylvester on prototyping: make validation 100 times cheaper; about 85% of ambitious ideas fail; a friend playing silently late into the night was a stronger signal than polite praise [Inven Global](https://www.invenglobal.com/articles/28382/building-rimworld-on-the-seventh-attempt-after-six-failures).

## Sources
- https://en.wikipedia.org/wiki/RimWorld
- https://rimworldwiki.com/wiki/AI_Storytellers
- https://rimworldwiki.com/wiki/Raid
- https://rimworldwiki.com/wiki/Raider
- https://rimworldwiki.com/wiki/Siege (excerpt only, no siege rules read)
- https://rimworldwiki.com/wiki/Mood
- https://rimworldwiki.com/wiki/Mental_break
- https://rimworldwiki.com/wiki/Wealth
- https://rimworldwiki.com/wiki/Work
- https://rimworldwiki.com/wiki/Combat
- https://rimworldwiki.com/wiki/Cassandra_Classic
- https://gamedeveloper.com/design/rimworld-dwarf-fortress-and-procedurally-generated-story-telling
- https://gamedeveloper.com/design/how-i-rimworld-i-fleshes-out-the-i-dwarf-fortress-i-formula
- https://www.invenglobal.com/articles/28382/building-rimworld-on-the-seventh-attempt-after-six-failures
- https://dtf.ru/50980-kak-sozdat-generator-istorii-sovety-avtora-rimworld
- https://gdcvault.com/play/1024686/-RimWorld-Contrarian-Ridiculous-and
