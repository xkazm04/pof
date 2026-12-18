# Undertale (2015, Toby Fox)
> Depth caveat: Fandom returned 402, wiki.gg 404, StrategyWiki 403, search was unavailable. This file rests on 4 fetched pages (Wikipedia Undertale in three chunks, Wikipedia Toby Fox in three chunks). Exact damage and attack-bar numbers are NOT verified. (recall) = unverified memory.

## Core loop and session shape
- Walk 2D rooms, meet monsters in turn-based encounters in which you dodge a bullet pattern with a heart, then FIGHT, ACT, ITEM or MERCY ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Fox started the battle system first (development began January 10, 2013) and built text and battle on arrays after reading a Wikipedia article on array data structures; conceived in December 2012 ([Wikipedia Toby Fox](https://en.wikipedia.org/wiki/Toby_Fox)).
- Built over 32 months in GameMaker: Studio; Kickstarter goal US$5,000, raised US$51,124 from 2,398 backers ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Fox wanted no required grinding and no fetch quests (same source). A run is short, about 6 to 8 hours (recall).
- Released September 15, 2015; 500,000+ copies in three months ([Wikipedia Toby Fox](https://en.wikipedia.org/wiki/Toby_Fox)).

## Abilities and player possibilities
- FIGHT: timed button presses; ACT: check stats and monster-specific actions; ITEM; SPARE after the right actions, or after attacking an enemy low on HP without killing it ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Soul mechanics: some bosses change how the heart moves; coloured obstacles and new mechanics are added as the game progresses (same source). Heart modes such as blue gravity: (recall).
- Build space is thin on purpose: few weapons/armour; the "build" is a moral stance (kill, spare, mix) (recall).
- Mastery ceiling: pacifist runs and the Genocide route demand pattern memorisation and repeated random encounters ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).

## Progression and balancing
- Killing grants EXP, which raises LOVE, and gold ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)); in the plot, LOVE and EXP are "level of violence" and "execution points" (same source). The stat system is thus a narrative metaphor.
- Genocide route: you must trigger random encounters in each area until no fightable monsters remain ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Enemy attacks change by how you treat them and by difficulty level (same source). Fox avoided Touhou-style density, using smaller, less dense patterns that reflect each enemy's personality, and compared them to WarioWare ([Wikipedia Toby Fox](https://en.wikipedia.org/wiki/Toby_Fox)).
- Damage formula, HP per LV table, attack-bar zones: not verified (recall only; the official LV 20 / 99 HP figure is memory).

## Story and quest design
- Routes: Neutral, True Pacifist (kill nothing; Flowey/Asriel finale), Genocide ("No Mercy": Sans killed, Chara erases the world; replay requires giving your soul to Chara, which permanently alters the True Pacifist ending) ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Boss dialogue changes by actions in earlier playthroughs; in Genocide, many characters evacuate and those who stay have altered dialogue (same source).
- Toriel originally had to be killed; Fox changed this before the demo, which led him to add sparing ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Quests are not fetch-based; encounters and puzzles are the vehicle for character introductions (recall).
- A playtester who loved Papyrus cried at the harsher date-rejection scene, so Fox softened it (2025 Famitsu interview, via [Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).

## Enemy and opponent intelligence
- Every monster has its own ACT set and attack personality; some bosses end when they finish talking (the first-pass file cites the same Wikipedia page).
- Monsters talk and show feelings during battle; attacks change with treatment ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Fox: "all monsters in RPGs like Final Fantasy are the same ... there's no meaning to that" (same source). Enemy AI is hand-authored, not systemic.
- Difficulty adapts only through scripted branches, not a director (recall).

## Feel
- The player controls a small heart and avoids attacks like a bullet-hell shooter inside a turn-based frame ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Music uses leitmotifs for characters, locations and themes; over 90% of songs were composed for the game ([Wikipedia Toby Fox](https://en.wikipedia.org/wiki/Toby_Fox), [Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Critics: combat "incredibly nuanced" and "unconventional, clever, and occasionally really difficult", and praised avoiding fights through conversation ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Input forgiveness values (heart hitbox size, i-frames): (recall).

## Primitives to steal
1. **Solve-or-kill option** - every fight has an ACT path to mercy plus a kill path. Why: the combat system becomes expression; the Toriel change showed the idea's origin. Avoid when production cannot afford per-enemy ACT writing.
2. **Short personality bullet patterns** - small, less-dense attacks per enemy, WarioWare-like. Why: telegraphs character and keeps enemy turns active. Avoid when you cannot test readability on small screens.
3. **Stats as metaphor** - EXP and LOVE reinterpreted as "execution points" and "level of violence". Why: mechanics make the argument. Avoid for games that want neutral power curves.
4. **Memory across runs** - boss dialogue changes with earlier playthroughs; Genocide permanently alters later endings. Why: replay and consequences feel real. Avoid when saves can't persist across runs.
5. **Content-light, no-grind design** - no required grinding, no fetch quests. Why: respects time; pacing stays on authored content. Avoid when the economy depends on repeat loops.

## What the designers said
- Fox: wanted "a system that satisfied my urge for talking to monsters" ([Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale)).
- Fox called playing without killing "the crux of one of the major themes of this game" (same source).
- Fox: bullet patterns drew on Super Mario RPG and Touhou but were kept short and smaller than Touhou's ([Wikipedia Toby Fox](https://en.wikipedia.org/wiki/Toby_Fox)).

## Sources
- [Wikipedia Undertale](https://en.wikipedia.org/wiki/Undertale) (three chunks)
- [Wikipedia Toby Fox](https://en.wikipedia.org/wiki/Toby_Fox) (three chunks)
