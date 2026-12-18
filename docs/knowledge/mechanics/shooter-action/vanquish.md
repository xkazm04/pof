# Vanquish (2010, PlatinumGames)

Research note: written with the web-search budget exhausted, so sources are limited to fetched pages. Anything not tied to a link is marked (recall).

## Core loop and session shape
- Third-person cover shooter built around a rocket-slide. Sam Gideon, in the Augmented Reaction Suit (ARS), fights Russian-faction robots on a hijacked space colony ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))).
- Encounters are open arenas where "players can use any part of a level in any order"; sliding makes levels "feel much smaller" ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)).
- Friendly NPCs appear in almost every encounter; they deal little damage but draw fire ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)).
- Short campaign; critics praised pace and criticised length, no multiplayer, mediocre plot ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))). Act count and playtime: (recall) about 5 acts, 4 to 6 hours.

## Abilities and player possibilities
- Rocket-slide: hold one button, slide feet-first; mostly invulnerable while sliding; camera unrestricted; can transition into cover, AR aim, or a bicycle-kick melee ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)).
- AR mode (slow-mo) has no dedicated button; entered by aiming in 3 situations: right after a dodge, airborne (vault or slide-kick), or while sliding. It aids headshots and lets the player "shoot extra" for more DPS ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)).
- Dodge costs no energy and chains straight into AR; the article calls it the third main mechanic.
- BLADE system holds 3 weapons from 8 standard types (+3 DLC); hold reload to swap. Upgrade chips raise ammo, firepower, blast radius. Picking up a weapon you own refills ammo; at full ammo it counts as one-third of an upgrade ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))).
- Extras: explosives, commandeering walkers and turrets, cigarettes to distract enemies, quick-time events against large foes (same page).
- Mastery ceiling: slide into AR headshots on weak points hittable from "100s of meters" ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)).

## Progression and balancing
- ONE meter: the suit heat gauge, tied to health and to energy for sliding and AR. Draining it fully overheats the suit, disabling both abilities until full; it refills fast if not fully drained ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)). Melee near enemies can also overheat ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))).
- Overheat length: about 15 s per a user review in the earlier note; not confirmed here (recall).
- Emergency AR: when heavy damage overheats the suit the player auto-enters AR for "about 10 seconds"; taking too much damage in that window is death ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)).
- Death penalty: on Normal and Hard, dying downgrades the active weapon one level; God Hard disables upgrades entirely ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))).
- Scoring penalises cover: time in cover lowers score ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game)); [Mikami page](https://en.wikipedia.org/wiki/Shinji_Mikami)). Cover is destructible.
- Not found: meter capacity, drain and recharge rates, slow-mo factor, damage numbers.

## Story and quest design
- Linear acts. Providence space colony seized by the Order of the Russian Star, San Francisco devastated, Moscow retarget threat; betrayal by President Winters; colony destroyed by nuke ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))).
- No choices or side quests. Story is cutscene-and-briefing between arenas; critics found the plot mediocre and dialogue corny (same page). The credits include a rail-shooting sequence with staff faces.

## Enemy and opponent intelligence
- Robots hide behind cover, snipers, shootable homing missiles, small weak points ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)). Destructible cover is also used against the player: one robot shot can blow away the wall you hide behind ([Mikami page](https://en.wikipedia.org/wiki/Shinji_Mikami)).
- Design effect: cover is a temporary tool, so enemy pressure pushes the player into the slide (stated design goal of the cover penalty).
- Behaviour trees, aggro rules, wave counts: not found (recall only).

## Feel
- Speed is the identity: Mikami wanted the "feeling of speed" from Casshern, so he added the slide to a shooter ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))).
- Slide doubles as defence (near-invulnerable) and offence setup; GameSpot praised it as "both a defensive escape and an offensive setup" ([Mikami page](https://en.wikipedia.org/wiki/Shinji_Mikami)).
- Cover stickiness is the part that has aged worst ([GameDeveloper](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)).
- PS3 was the lead platform, to avoid a repeat of the criticised Bayonetta PS3 port ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))).

## Primitives to steal
- **Single suit meter (risk budget).** Rule: one gauge pays for mobility, slow-mo and melee, and also is your health buffer; empty means a lockout. Why: every use is a visible bet and the player self-regulates. Not when: players already feel starved, or the gauge covers so many verbs it reads as unfair.
- **Contextual slow-mo gate.** Rule: slow-mo is only reachable from a movement action (dodge, airborne, slide), never on demand. Why: ties the power to skilled movement and removes a button. Not when: the game has no fast movement verbs.
- **Cover is a penalised, destructible resource.** Rule: score loses points per cover use and cover breaks. Why: turns a safe-by-default mechanic into a limited tool. Not when: tactical or stealth designs that need cover as the core.
- **Last-chance slow-mo (emergency AR).** Rule: lethal damage grants about 10 s of slow-mo and the lockout instead of death. Why: converts a loss into a dramatic, skill-testing recovery. Not when: it would trivialise difficulty; Vanquish bounds it by killing the player on more damage.
- **Death downgrades loadout.** Rule: dying drops the active weapon one upgrade level on Normal/Hard. Why: soft penalty that keeps retries cheap. Not when: it snowballs a bad run into an unwinnable one.

## What the designers said
- Mikami wanted a game like Casshern with guns, building on his brawler God Hand; the slide came from keeping Casshern's feeling of speed ([Wikipedia](https://en.wikipedia.org/wiki/Vanquish_(video_game))).
- The cover system "significantly improved" with destructible cover and a ranking penalty per cover use, per the Mikami article summary ([Wikipedia](https://en.wikipedia.org/wiki/Shinji_Mikami)). No direct interview was fetched; these are encyclopedia paraphrases.

## Sources
- [GameDeveloper: Dissecting the core mechanics of Vanquish](https://gamedeveloper.com/design/dissecting-the-core-mechanics-of-vanquish)
- [Wikipedia: Vanquish](https://en.wikipedia.org/wiki/Vanquish_(video_game))
- [Wikipedia: Shinji Mikami](https://en.wikipedia.org/wiki/Shinji_Mikami)
- [Wikipedia: Character action game](https://en.wikipedia.org/wiki/Character_action_game) (read; no Vanquish content)
- Blocked and not read: Giant Bomb review (403), Eurogamer, IGN, GameSpot, fandom wikis.
