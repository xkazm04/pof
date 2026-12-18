# Darkest Dungeon (2016, Red Hook Studios)

## Core loop and session shape
- Hamlet hub (recruit, heal, upgrade, relieve stress) then expeditions: party of four through a procedural dungeon, real-time movement, turn-based combat; permadeath ([WP](https://en.wikipedia.org/wiki/Darkest_Dungeon)).
- Expedition lengths Shrieker / Short / Medium / Long / Boss, with resolve XP of 1/2/3/4/4 on Apprentice difficulty, doubled on Veteran, quadrupled on Champion ([wiki.gg Resolve](https://darkestdungeon.wiki.gg/wiki/Resolve)).
- Hamlet buildings upgrade with heirlooms (Crests, Busts, Deeds, Portraits); costs rise steadily; stress relief costs gold per use ([wiki.gg Hamlet](https://darkestdungeon.wiki.gg/wiki/Hamlet)).

## Abilities and player possibilities
- 20 classes, each with own stats and skills that improve over time; combat ranks (position matters) inspired by The Bard's Tale ([WP](https://en.wikipedia.org/wiki/Darkest_Dungeon)).
- Resources: HP, stress, light (torch), food, and consumables. Risk/reward: pushing deeper with low light raises loot and crit for both sides.
- Light: 100 at entry, minus 1 per segment, minus 6 per new area. Radiant 76-100 (no stress, +25% monster surprise), down to Black as Pitch 0 (+40% stress, loot 95% on curios, +12.5 monster ACC, +25% monster damage, hero crit +3%) ([wiki.gg Light](https://darkestdungeon.wiki.gg/wiki/Light)).
- Build space: team composition by rank, quirks (up to 5 positive + 5 negative), trinkets, camping skills (see wiki pages). Mastery ceiling is managing stress across a roster, not only one fight.

## Progression and balancing
- Resolve levels 0 Seeker to 6 Legend; each level adds 10% to trap disarm and resistance to stun/blight/bleed/move/debuff ([wiki.gg Resolve](https://darkestdungeon.wiki.gg/wiki/Resolve)).
- Underleveled heroes: +20 stress per level gap on entering and +25% stress damage per level gap (same). XP needed: Radiant totals 2/7/13/21/29/40; Darkest 2/8/14/24/36/48 (same).
- Stress gauge 0 to 200, check at 100. Reaching 100: base 25% Virtue, else Affliction; Virtue resets stress to 40-45 and heals party 6. Reaching 200 is a heart attack: Death's Door, or death if already there ([wiki.gg Stress](https://darkestdungeon.wiki.gg/wiki/Stress), [Afflictions](https://darkestdungeon.wiki.gg/wiki/Afflictions)).
- Stress relief numbers: kill 50% chance heal 3; crit heals attacker 3; trap disarm heals 8; idle in estate 5/week ([Stress](https://darkestdungeon.wiki.gg/wiki/Stress)).
- Death's Door at 0 HP: -10 ACC, -25% DMG, -5 SPD, +33% stress; each further hit rolls a death-blow resist, base 67%, capped at 87% ([wiki.gg Death's Door](https://darkestdungeon.wiki.gg/wiki/Death%27s_Door)).
- Quirks: after expedition, success: positive chance 50 - 0.10*stress, negative 30 + 0.20*stress; failure: 40 - 0.15*stress and 40 + 0.30*stress. Each negative quirk has a 25% chance to lock per mission ([wiki.gg Quirks](https://darkestdungeon.wiki.gg/wiki/Quirks)).
- Difficulty: Stygian +20% enemy HP and +3% crit; Radiant doubles idle stress heal to 10 ([wiki.gg Difficulty](https://darkestdungeon.wiki.gg/wiki/Difficulty)).

## Story and quest design
- Frame: ancestor's mansion beneath which cosmic horror waits; story told by a Lovecraft-inspired narrator (Wayne June) reacting to play events ([WP](https://en.wikipedia.org/wiki/Darkest_Dungeon)).
- Narrative lives in systems: afflictions, barks, quirks, history. Heroes tend to fall into the same afflictions again ([GD deep dive](https://gamedeveloper.com/design/game-design-deep-dive-i-darkest-dungeon-s-i-affliction-system)).
- Boss quests unlock Ancestor's Memoirs in the Hamlet ([Hamlet](https://darkestdungeon.wiki.gg/wiki/Hamlet)).

## Enemy and opponent intelligence
- Enemies telegraph through scripted skill triggers: Prophet uses a fixed skill at the start of every round and another at the end; Bone Bearer revives a dead ally each round end and gives all others +25% DMG while alive ([wiki.gg Enemies](https://darkestdungeon.wiki.gg/wiki/Enemies_(Darkest_Dungeon))).
- Bosses use summons and objectives: Collector summons 3 Collected (16 HP each), Fanatic has a 70 HP Pyre as separate target, Shambler summons tentacles (same).
- Bosses carry HP in the 70-132 band; Wilbur/Swine Prince reactivity (skill used if Wilbur is hurt) (same).
- At 0 light, hallway battles may become Shambler ambushes: 1% / 8% / 12% by difficulty ([Light](https://darkestdungeon.wiki.gg/wiki/Light)).
- General enemy target-picking rules: not retrieved.

## Feel
- Stress is shown as numbers; designers first wanted to hide it. Affliction check gets a banner, tense pause, then fullscreen splash ([GD deep dive](https://gamedeveloper.com/design/game-design-deep-dive-i-darkest-dungeon-s-i-affliction-system)).
- Every class-and-affliction pair has barks, and nearly every affliction act is preceded by a bark that signals what the hero is about to do (same).
- A symbol above the hero shows they are acting on their own (same).
- Early Access feedback: corpse-based positioning and random heart attacks were added in July 2015 then made optional after backlash ([WP](https://en.wikipedia.org/wiki/Darkest_Dungeon)).

## Primitives to steal
1. **Stress meter with a 100-threshold test** - second health bar, test at 100 yields virtue (~25%) or affliction, dread builds tension. Not for games where players cannot see stress coming.
2. **Loss of agency as consequence** - afflicted heroes act-out ~30-40% of the time (e.g., Paranoid 31.25% total: party stress, move back, random skill, attack ally) ([Afflictions](https://darkestdungeon.wiki.gg/wiki/Afflictions)). Keeps the player a commander, not a puppeteer. Not for competitive modes.
3. **Telegraph by bark** - an audible/visible cue precedes each involuntary act, so surprises feel fair.
4. **Light as risk-for-reward dial** - one consumable meter raises both danger and loot (Light table). Not when there is no safe baseline.
5. **Quirk lock economy** - quirks accrue by outcome and stress, may lock at 25%/mission, are removed for gold per week. Gives a persistent character history; avoid unbounded stacking (hence the 5+5 cap).
6. **Death's Door buffer** - death takes two hits with a 33% base death chance, producing dramatic near-death moments instead of instant loss.

## What the designers said
- Tyler Sigman: afflictions were inspired by a Band of Brothers scene where a steady leader shell-shocks; the principle was "heroes are human" ([PC Gamer](https://www.pcgamer.com/au/how-darkest-dungeon-got-inspiration-from-band-of-brothers-and-aliens/)).
- Designers: the system deliberately limits player agency to make players feel like squad leaders choosing whom to sacrifice ([GD deep dive](https://gamedeveloper.com/design/game-design-deep-dive-i-darkest-dungeon-s-i-affliction-system)).

## Sources
- [GD: affliction system deep dive](https://gamedeveloper.com/design/game-design-deep-dive-i-darkest-dungeon-s-i-affliction-system)
- [PC Gamer: Band of Brothers and Aliens](https://www.pcgamer.com/au/how-darkest-dungeon-got-inspiration-from-band-of-brothers-and-aliens/)
- [Wikipedia: Darkest Dungeon](https://en.wikipedia.org/wiki/Darkest_Dungeon), [Darkest Dungeon II](https://en.wikipedia.org/wiki/Darkest_Dungeon_II)
- wiki.gg: [Stress](https://darkestdungeon.wiki.gg/wiki/Stress), [Light](https://darkestdungeon.wiki.gg/wiki/Light), [Resolve](https://darkestdungeon.wiki.gg/wiki/Resolve), [Afflictions](https://darkestdungeon.wiki.gg/wiki/Afflictions), [Quirks](https://darkestdungeon.wiki.gg/wiki/Quirks), [Hamlet](https://darkestdungeon.wiki.gg/wiki/Hamlet), [Death's Door](https://darkestdungeon.wiki.gg/wiki/Death%27s_Door), [Enemies](https://darkestdungeon.wiki.gg/wiki/Enemies_(Darkest_Dungeon)), [Difficulty](https://darkestdungeon.wiki.gg/wiki/Difficulty)
