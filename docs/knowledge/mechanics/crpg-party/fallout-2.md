# Fallout 2 (1998, Black Isle Studios / Interplay)
> Deep pass 2026-12-18. Links = pages read (fetch tool returns page summaries). (recall) = unverified memory. Rules numbers are shared with Fallout 1 where the cited sources say so; see [fallout.md](fallout.md).

## Core loop and session shape
- Same loop as Fallout 1 (real-time exploration, turn-based combat on noticing) in a far larger world set 80 years later (2241): the Chosen One must find a G.E.C.K. to save Arroyo ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_2)).
- The hard timer is gone: the first quest can be mostly skipped, hometown reputation slowly declines the longer you take, and play continues after the main story for up to 13 in-game years before an automatic end (Wikipedia, [Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)).
- Mandate from the producers: "It has to be out in a year, and it has to be fifty percent bigger" (Scott Everts, Shacknews). Roughly 18 months from a mid-1997 start to Christmas 1998 with most of the game made in about 8 months ([Game Developer, Urquhart](https://gamedeveloper.com/design/20-years-of-i-fallout-i-lessons-learned-shipping-games-in-the-wasteland)); Urquhart told a 1998 audience "basically nine months to make the whole game" (Wikipedia).
- Session shape: a chain of city-states (Arroyo, Klamath, Den, Vault City, New Reno, Broken Hills, Navarro, San Francisco) each authored by a small sub-team, plus a car that cuts travel time (Shacknews; car in recall for travel-time effect).

## Abilities and player possibilities
- Same SPECIAL base: 7 stats (1-10, 40 total), 18 skills (3 tagged), 2 traits of 16, perk every 3 levels (4 with Skilled); 69 regular perks plus 10 special perks obtainable only by particular means ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_2)).
- Derived: HP 15+2xEN+ST; AP 5+AG/2; AC = AG + armor; carry 25+25xST lb; melee dmg ST-5 (min 1); Sequence 2xPE; crit chance = LK; NPC slots = CH/2 rounded down; combat armor 40% DR ([ludo.guide](https://www.ludo.guide/guide/fallout-2/derived-statistics); the page says it follows the Fallout manual and states no difference from Fallout 1).
- Companions: up to 14 recruitable with configurable inventory, weapon and combat style (not dogs); recruit slots capped by Charisma (Wikipedia, ludo.guide). Party AI was improved so companions stopped running in front of gunfire ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)).
- The car and its trunk act as a storage verb; a scripted trunk wandered like a party member because companion AI applied to it ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2), [Game Developer](https://gamedeveloper.com/design/20-years-of-i-fallout-i-lessons-learned-shipping-games-in-the-wasteland)).
- Mastery: multiplicity of solutions from the first game, "each NPC in the game could be killed" and a timed bomb in a priestess's desk was a praised exploit (Cain, [GameBanshee](http://www.gamebanshee.com/9p86r)).

## Progression and balancing
- Hit resolution identical in the executable analysis: TOHIT - d100 >= 0 hits; crit chance (Luck + traits/perks + aimed penalty + trunc margin/10)%; critical misses from the same roll; five effect tiers per weapon class ([combat algorithm PDF](https://fodev.net/files/mirrors/fo2calg.pdf)). Jinxed (trait or the dog perk) gives a 50% chance to upgrade a miss to a critical failure (same).
- Perk cadence 3 levels = a build choice every ~3 levels; the later series moved to every 2 (NV) and every 1 (F3) ([earlier note in crpg-party.md](../crpg-party.md), citing Giant Bomb).
- Reputation is new: affects how towns and factions treat you, opening or closing quests, can make you shunned or hostile on sight; positive reputation unlocks questlines and alternative solutions; karma shifts endings ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_2)).
- Level cap (recall: 99 with XP-gated levels); not stated in sources read.
- Balance reality: the team admits it was "made too big", with bugs, a late tutorial (Temple of Trials) that "didn't really fit the world" and a boxing arena "just glued on"; saves were incompatible with patches ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2), [Game Developer](https://gamedeveloper.com/design/20-years-of-i-fallout-i-lessons-learned-shipping-games-in-the-wasteland)).

## Story and quest design
- Structure: two required main quests with a long optional middle; hometown rescue then the Enclave oil rig and Frank Horrigan (chain-gun arms) as final boss ([Wikipedia](https://en.wikipedia.org/wiki/Fallout_2), [Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)).
- Process: the team split into groups, one per town and surroundings; Boyarsky attributes tonal shifts between towns to this ([Game Informer](https://www.gameinformer.com/FalloutOralHistory-PartI), also Shacknews: Vault City started by Cain and Boyarsky, handed to Urquhart then Avellone who found it "very bare bones" and added quests; New Reno is Avellone's best-known work; Broken Hills built by Dan Spitzley with Colin McComb lead and thin content filled with oddities).
- Tone drift: pop-culture jokes expanded "a little overboard" (Everts); DeMilt: lost some of the first game's cohesion; Avellone: "uneven release and an uneven play experience" ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)). Boyarsky regrets dated jokes such as a Britney Spears one ([Game Informer](https://www.gameinformer.com/FalloutOralHistory-PartI)).
- Design inheritance: Cain's "each quest had myriad solutions" from Fallout 1 ([GameBanshee](http://www.gamebanshee.com/9p86r)); original FO2 design was thrown out and redone in 3-4 months after the founders left (Cain, Shacknews).
- Scripting risk: DeMilt calls scripting "super dangerous" when handed to non-programmer designers (Shacknews).

## Enemy and opponent intelligence
- Combat AI was a priority for NPCs in 1998 (Urquhart, as summarized from a 1998 interview in search results; not read in full).
- AI packets (flee at % HP lost: 0/25/40/60/75/never; min hit chance gate; snipe, charge, stay_close distance modes; area-attack safety; chem use stims at <60% or <30% HP; best-weapon ladders) are the authored temperament knobs ([fodev ai.txt](https://fodev.net/files/fo2/ai_txt.html)). Party members also use `disposition` (coward, defensive, aggressive, berserk) offsets from a custom packet (same).
- Boss design: Horrigan is a damage sponge with a chain gun (Shacknews); numbers (recall).
- Fumble tables punish both sides: AI with a bad miss can drop weapon or hit allies, making fights chaotic ([PDF](https://fodev.net/files/mirrors/fo2calg.pdf)).

## Feel
- Same turn-based, AP-costed, aimed-shot combat; two quick weapon slots; burst fire (Wikipedia).
- Big world built tile by tile in an editor with no copy-paste (Everts via Urquhart), which gave towns hand-placed texture but cost time ([Game Developer](https://gamedeveloper.com/design/20-years-of-i-fallout-i-lessons-learned-shipping-games-in-the-wasteland)).
- Readability: item and companion bugs (car trunk walking, ghoul run over then walking away) became part of its legend (Shacknews).

## Primitives to steal
1. **Hometown decay instead of a hard timer** - the opening quest's reputation slowly falls as time passes; the game never ends early. Why: pressure without fail-state. Not when you need a tight three-act pacing.
2. **Companion slots from Charisma (CH/2)** - a stat limits party size so a social build pays in people. Why: gives social stat a combat payoff. Not in single-companion designs.
3. **Reputation as a unlock/shun field** - per-town standing opens quests, alternative solutions, or hostility. Why: world remembers you. Not when towns are not authored with multiple states.
4. **Town = small authored team unit** - one owner per town with its own tone. Why: parallel production. Not without a tone lead; the game's inconsistent tone is the cost.
5. **AI packet disposition offsets for party members** - one base packet, +-N shifts to coward/defensive/aggressive/berserk. Why: cheap companion stance toggle. Not for tactical companion control (needs explicit orders).
6. **Late tutorial anti-pattern** - Temple of Trials was a late addition that did not fit; ship the onboarding with the world fiction or accept it feels glued on.

## What the designers said
- Scott Everts: "One of our mistakes on Fallout 2 was we made it too big" ([Shacknews](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2)).
- Feargus Urquhart's lessons: do not over-push the team, set reasonable ship dates, plan save compatibility, ask for the tools you need, "not something I ever want to repeat again" ([Game Developer](https://gamedeveloper.com/design/20-years-of-i-fallout-i-lessons-learned-shipping-games-in-the-wasteland)).
- Eric DeMilt: "We didn't have that sort of guiding hand" after the founders left (Shacknews).

## Sources
[Wikipedia](https://en.wikipedia.org/wiki/Fallout_2); [Shacknews oral history](https://shacknews.com/article/114982/world-on-fire-the-oral-history-of-fallout-and-fallout-2); [Game Developer: Urquhart lessons](https://gamedeveloper.com/design/20-years-of-i-fallout-i-lessons-learned-shipping-games-in-the-wasteland); [ludo.guide FO2 derived stats](https://www.ludo.guide/guide/fallout-2/derived-statistics); [FO2 combat algorithm PDF](https://fodev.net/files/mirrors/fo2calg.pdf); [fodev ai.txt](https://fodev.net/files/fo2/ai_txt.html); [GameBanshee Fallout interviews](http://www.gamebanshee.com/9p86r); [Game Informer oral history](https://www.gameinformer.com/FalloutOralHistory-PartI).
