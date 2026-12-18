# The Witcher 3: Wild Hunt (2015, CD Projekt Red)

Research note: the web-search budget ran out mid-lane; Fandom (402), Game Developer's GDC 2023 quest takeaways (page body not served), and GDC Vault slides were unreachable. Combat and economy numbers come from one wiki; unverified items are marked (recall).

## Core loop and session shape
- Open-world third-person action RPG: noticeboards and NPCs give quests; Witcher Contracts (monster hunts) and Treasure Hunts (top-tier gear) are the side-quest types ([Wikipedia](https://en.wikipedia.org/wiki/The_Witcher_3:_Wild_Hunt)).
- Contract loop: investigate with Witcher senses, prepare with bestiary (oils, potions, bombs), fight, collect (recall; the structure is common knowledge but not source-verified here).
- XP comes mainly from quests; each level grants ability points for four trees (combat, signs, alchemy, general) (Wikipedia).
- First playthrough of the open world felt empty even with quests, so points of interest were added (Wikipedia). Scale: about 1,500 people, 3.5 years, reported US$67-81M, 450,000-word script, 950 speaking roles; 5,000 bugs in December 2014 pushed launch from February 2015 (Wikipedia).

## Abilities and player possibilities
- Light attack fast/weak, heavy slow/strong; steel for humans/animals, silver for monsters (red bar = steel, silver-and-red bar = silver); swords degrade and need repair; block and counter ([Wikipedia](https://en.wikipedia.org/wiki/The_Witcher_3:_Wild_Hunt); [Fextralife Combat](https://thewitcher3.wiki.fextralife.com/Combat)).
- Dodge/roll: more distance, few invulnerability frames, easily interrupted; backstep: shorter but no damage during animation (Fextralife).
- Five signs: Aard (stagger), Axii (confuse/remove from combat temporarily), Igni (burn, scales with intensity), Yrden (slow area), Quen (shield absorbing 5% of max Vitality). Signs consume the entire stamina bar per the wiki page; mounted, only Axii works (Fextralife).
- Alchemy: potions, decoctions, oils, bombs. Toxicity max base 100 (+30 Metabolic Control), potion toxicity decays ~1 per 2 s, overdose threshold 75% of max; decoctions add 50 toxicity (Basilisk 40) and do not decay; up to 4 potions in quickslots; meditating 1+ hour with one strong alcohol refills all potion charges, decoctions and bombs ([Fextralife Potions](https://thewitcher3.wiki.fextralife.com/Potions)).
- Build space: four skill trees with mutagens boosting sign power (Wikipedia); a hybrid build is the default; Gwent as a minigame replaced earlier proposals of drinking, knife throwing and ice skating (Wikipedia).
- 96 action sequences vs 20 in Witcher 2; 80 monsters (Fextralife).

## Progression and balancing
- Enemies do not scale with the player; level difference is colour-coded: white (weak), green (near level), red/skull (level 6+ above, "should not be attempted" though possible) (Fextralife).
- Alchemy gating: oils boost damage against a monster class, bombs lower defence, weaknesses listed in the bestiary (Fextralife).
- Economy: with months to ship, economy/crafting/inventory were incomplete; Matthew Steinke drew a system context diagram and wrote a pricing formula from damage, defence or healing rate, tested by polynomial least squares; it reportedly removed bugs and cut load times (Wikipedia). Region economies change prices and crafting costs.
- Difficulty: several settings, with Death March the top (Wikipedia mentions diverse difficulty settings and "Death March" in the Fextralife combat page). Exact multipliers not retrieved.
- The final boss was widely seen as too easy relative to preceding compulsory bosses (GDC review PDF below), a pacing-of-difficulty lesson.

## Story and quest design
- Side quests cross paths with main quests; White Orchard's central mystery is revealed piecemeal through "random" side quests, so side quests explore the setting without exposition dumps ([Haque, GDC Game Narrative Review 2016](https://media.gdcvault.com/gdc2016/GameNarrativeReview/Haque_Game%20Narrative%20Review.pdf)).
- Three steps to meaningful choice (Haque): (1) no morality meter, the player is the judge; (2) subvert foresight, consequences show hours later so save-scumming costs real progress; (3) interconnected quests so side-quest choices feel narratively loaded. Example: the arsonist quest where neither handing him over nor taking the bribe is "right".
- The Bloody Baron chain is cited as the highlight: side quest that swerves in and out of the main plot with multiple outcomes (Haque).
- Writing constraints: side-quest dialogue capped at 15 lines early, writers justify extension; each character a unique personality; options written as morally ambiguous (Wikipedia).
- Quest-design principles from the designers: support more paths than you block; assets changes can create shortcuts; cutscenes must handle approach angles, weather, time of day; cut characters who lack a story ("it's better to remove them completely"); declare "war on fetch quests" but item-bringing is fine if it triggers an interesting conversation ([MCV](https://mcvuk.com/the-witcher-3-quest-designers-talk-balancing-story-with-gameplay-and-declaring-war-on-fetch-quests/)).
- Writers vs quest designers tension: writers "don't, at times, understand what you can and can't do in a game"; quest team supplies broad scenarios, narrative team details them ([PC Gamer 2014](https://www.pcgamer.com/the-witcher-3-preview-how-to-build-an-rpg-with-36-endings/2)). Endings: article headline promises 36; Wikipedia's plot lists three Ciri outcomes driven by tracked choices.
- Quest director's ten lessons (GDC 2023) are cited in the sibling file crpg-party.md but the page body was not retrievable here.

## Enemy and opponent intelligence
- Monster design is knowledge-gated: bestiary lists weaknesses; prep with oils/bombs/potions is the "intelligence" the player supplies (Fextralife; recall for contract flow).
- Combat critics: lock-on unreliable, dodging inconsistent, weapon degradation disliked (Wikipedia reception).
- Level colour lets players read threat in advance; no scaling means the world has real "go back later" gates (Fextralife).
- Camera: long shots for multi-enemy fights, close-ups for intimate duels; animations under one second for fast succession; influences: Dark Souls and Demon's Souls (Wikipedia).
- No director AI documented in what I read.

## Feel
- Short animations chain quickly; signs are instant; backstep i-frames give a safe dodge (Wikipedia; Fextralife).
- Criticisms: floaty lock-on, repetitive Witcher Senses, clumsy UI, frame rate issues (Wikipedia).
- Audio: Battle of Grunwald re-enactment recorded for battle, marching, blacksmithing and arrow sounds (Wikipedia).
- Level design influences: Zelda, Red Dead Redemption, Gothic (Wikipedia).

## Primitives to steal
1. **No-scaling world with colour-coded danger.** Enemy level fixed; UI shows gap (white/green/red at 6+). Why: honest difficulty, return-later fantasy. Not for: tiny worlds where players can wander to the wrong end.
2. **Delayed, opaque consequences.** No morality meter, results appear hours later, savescumming loses progress. Why: choices feel weighty. Cost: needs much reactive content; keep a small set of load-bearing flags.
3. **Side quests cross main arcs.** One character from a minor quest returns in the main line. Why: world feels single. Not for: modular filler content.
4. **Fetch-quest filter.** An item delivery needs a conversation payoff or it is cut. Why: kills grind. Not for: tutorials.
5. **Toxicity-limited consumables with meditation refill.** Potion budget capped by a toxicity meter (100 base, 75% overdose), refills with one alcohol and an hour of rest. Why: removes inventory spam, keeps prep meaningful. Not for: survival games needing scarcity.
6. **Pricing formula from stats.** Item price derived from damage/defence/heal rate, verified by regression. Why: economy self-consistent and cheap to test (Steinke via Wikipedia).

## What the designers said
- Designers on fetch quests: "Yes, we have declared war on 'fetch quests'" ([MCV](https://mcvuk.com/the-witcher-3-quest-designers-talk-balancing-story-with-gameplay-and-declaring-war-on-fetch-quests/)).
- Story director: an ideal quest makes the player put the controller away, stand up and start walking (headline only: [PC Gamer](https://www.pcgamer.com/games/the-witcher/the-witcher-3s-story-director-says-an-ideal-quest-is-constructed-in-such-a-way-that-the-player-puts-the-controller-away-stands-up-and-starts-walking/)).
- Szamalek on paths: nice to have "as many different paths and different possibilities as possible", but limited by budget ([PC Gamer 2014](https://www.pcgamer.com/the-witcher-3-preview-how-to-build-an-rpg-with-36-endings/2)).

## Sources
- https://en.wikipedia.org/wiki/The_Witcher_3:_Wild_Hunt (2 chunks)
- https://mcvuk.com/the-witcher-3-quest-designers-talk-balancing-story-with-gameplay-and-declaring-war-on-fetch-quests/
- https://www.pcgamer.com/the-witcher-3-preview-how-to-build-an-rpg-with-36-endings/2
- https://media.gdcvault.com/gdc2016/GameNarrativeReview/Haque_Game%20Narrative%20Review.pdf
- https://thewitcher3.wiki.fextralife.com/Combat
- https://thewitcher3.wiki.fextralife.com/Potions
- https://thewitcher3.wiki.fextralife.com/Alchemy (ingredient table only)
- https://www.pcgamer.com/games/the-witcher/the-witcher-3s-story-director-says-an-ideal-quest-is-constructed-in-such-a-way-that-the-player-puts-the-controller-away-stands-up-and-starts-walking/ (headline only)
