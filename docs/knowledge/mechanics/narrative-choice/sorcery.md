# Sorcery! (2013-2016, inkle)
> Deep pass 2026-12-18. Source quality note: no inkle postmortem or talk was reachable (Game Developer URLs returned index pages, no search budget remained). Interactive-game specifics beyond the inkle product page are mostly (recall). Based on Steve Jackson's gamebooks (1983-1985).

## Core loop and session shape
- Four parts: The Shamutanti Hills (iOS May 2013), Kharé: Cityport of Traps (Nov 2013), The Seven Serpents (Apr 2015), The Crown of Kings (Sept 2016); Complete Collection on consoles June 2022 ([Wikipedia: Sorcery!](https://en.wikipedia.org/wiki/Sorcery!_(video_game))).
- You plot your own journey across a hand-drawn 3D world map of Kakhabad, then resolve encounters in text ([inkle: Sorcery!](https://www.inklestudios.com/sorcery/)).
- Part 3 adds a map explored along two intertwined timelines (Wikipedia).
- One adventurer's upgrades and equipment carry across all four parts and clues in one part can help in another ([Wikipedia: Steve Jackson's Sorcery!](https://en.wikipedia.org/wiki/Steve_Jackson%27s_Sorcery!)).

## Abilities and player possibilities
- Choose warrior or wizard; wizard is weaker in combat but has access to 48 spells, each a three-letter word (ZAP lightning, HOT fireball) (Wikipedia: Steve Jackson's Sorcery!).
- Casting is memory-based: you are shown a few spell words, false words appear among the right ones so casts can fail; many spells need an item (GOB needs goblin teeth) and each attempt costs Stamina (same). The inkle version has you spell names from a star sky and spirit animal (Wikipedia: Sorcery!).
- Libra, the patron goddess, can be called once per adventure to restore Skill, Stamina or Luck, cure a curse or escape a situation (Wikipedia: Steve Jackson's Sorcery!).
- Play as male or female; honor or lie, cheat and steal ([inkle](https://www.inklestudios.com/sorcery/)).
- Swindlestones: a game of lies and deceit against the citizens of Kharé (inkle).
- Effects of spells are "weird and wonderful" and can change the story (inkle).

## Progression and balancing
- Gamebook lineage: Skill, Stamina, Luck rolled with six-sided dice; combat and tests resolved by dice ([Wikipedia: Fighting Fantasy](https://en.wikipedia.org/wiki/Fighting_Fantasy)). The original used dice images at page bottoms to flip a roll.
- Video-game combat uses turn-by-turn energy rather than the book's simple opposed roll (Wikipedia: Sorcery!). Touch-based sword duelling where you "outwit monsters by learning their weaknesses and tells" (inkle). Exact swipe mapping (attack, parry, thrust, feint, energy cost) is (recall).
- Spell economy is Stamina; one-off Libra call is the global heal; equipment persists across parts.
- Sold over 100,000 copies of the series by April 2014 ([inkle: 80 Days](https://www.inklestudios.com/2014/04/01/eighty-days)).
- Reception: Metacritic iOS 85, 88, 90, 89 for parts 1-4 (Wikipedia: Sorcery!).

## Story and quest design
- "Thousands of choices"; the story "is rewritten based on how you play" (inkle).
- Structure (recall): a quest to the Crown of Kings through a sequence of regions (hills, a trap city, serpent-guarded land, a final city), each part ending on a cliff for the next.
- Consequence design lesson (recall, from inkle's own later view): Sorcery!'s consequences felt more arbitrary than the stakes in 80 Days, which led to husbandable resources there.
- Tooling: inklewriter was behind Sorcery! and 80 Days; 80 Days uses the same 3D-based engine as Sorcery! ([inkle: 80 Days](https://www.inklestudios.com/2014/04/01/eighty-days)). ink is "markup, not programming" and text-first, with diverts as hyperlinks between passages and live play-as-you-write testing ([inkle: ink](https://www.inklestudios.com/ink/)).

## Enemy and opponent intelligence
- Monsters have tells and weaknesses to read in duels (inkle). Each enemy type is a pattern puzzle (recall).
- Citizens in Swindlestones are bluff opponents: a probability game plus tells (recall).
- Procedurally generated descriptions of combat action are produced to keep fights readable (inkle).

## Feel
- Touch interface: swipe-and-hold duels; hand-drawn map with fog (recall).
- Soundtrack by David Wise (Wikipedia: Sorcery!).
- Text is short-paragraph and branching on small state flags (recall).

## Primitives to steal
- **Spell-by-word memory test**: spells are short words picked from a decoy list, costed in the main resource. Why: skill expression in a text game without real-time input. Do not use where the player cannot learn the words (provide a reference).
- **One-shot divine rescue**: a single per-run recovery (Libra). Why: risk tolerance with a safety net. Do not use in permadeath-themed designs.
- **Persistent build across installments**: gear and clues carry over parts. Why: long-form attachment. Do not use for first-time-friendly standalone entries without a catch-up kit.
- **Readable-duel tells**: each enemy has an observable tell and a weakness. Why: learnable combat. Do not use if variety is low.
- **Text-first scripting (ink)**: markup with logic inside; diverts and live testing. Why: writers can ship branching. Do not use when your logic dwarfs your text.

## What the designers said
- inkle describes ink as "Markup, not programming": text first, code inserted ([ink](https://www.inklestudios.com/ink/)).
- inkle's pitch: a story "rewritten based on how you play" with honor or deceit as playstyles ([Sorcery! page](https://www.inklestudios.com/sorcery/)).
- No direct designer interview quote could be verified; the 80 Days post confirms shared tooling and engine ([inkle](https://www.inklestudios.com/2014/04/01/eighty-days)).

## Sources
- [Wikipedia: Sorcery! (video game)](https://en.wikipedia.org/wiki/Sorcery!_(video_game))
- [Wikipedia: Steve Jackson's Sorcery!](https://en.wikipedia.org/wiki/Steve_Jackson%27s_Sorcery!)
- [Wikipedia: Fighting Fantasy](https://en.wikipedia.org/wiki/Fighting_Fantasy)
- [inkle: Sorcery!](https://www.inklestudios.com/sorcery/)
- [inkle: ink](https://www.inklestudios.com/ink/)
- [inkle: 80 Days announcement](https://www.inklestudios.com/2014/04/01/eighty-days)
