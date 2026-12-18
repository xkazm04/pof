# Last Epoch (2024 1.0; early access 2019, Eleventh Hour Games)

Evidence note: strong on crafting, defenses and endgame (dev posts and Maxroll); weak on enemy AI and story (little published). Gaps are marked.

## Core loop and session shape
- Campaign (time-travel story) then endgame in the Monolith of Fate; the campaign is the on-ramp and Monolith content opens at the End of Time ([Monolith post](https://forum.lastepoch.com/t/end-game-system-update-monolith-of-fate/21650)).
- Monolith turn: choose one of two Echoes (each with a risk/reward modifier), modifiers stack as you go, a Quest Echo appears after enough Echoes and leads to the timeline climax; you can portal out between Echoes without losing progress; one gold re-roll of options ([Monolith post](https://forum.lastepoch.com/t/end-game-system-update-monolith-of-fate/21650)).
- The later overhaul replaced the binary path with a random web of echoes, deterministic quest-progress bar (any echo advances it), visibility two steps ahead, Arena Echoes of 12 to 18 waves (about 25% as common as standard echoes). Stated reason: Quest Echoes reset progress so players skipped them to farm; progress was "mostly a number going up" ([Monolith overhaul](https://forum.lastepoch.com/t/monolith-overhaul/37245/1)).
- Conquering a timeline gives a choice of one of three random Blessings (permanent buffs inside and outside the Monolith); replay to re-roll; empowering a timeline improves blessings but strengthens enemies ([Monolith post](https://forum.lastepoch.com/t/end-game-system-update-monolith-of-fate/21650)).
- Since patch 0.7.9 Monolith content no longer scales with character level, to give "more concrete goals" ([same](https://forum.lastepoch.com/t/end-game-system-update-monolith-of-fate/21650)).

## Abilities and player possibilities
- 5 base classes, each with 3 masteries chosen at a point in the campaign; a mastery adds new powers, not cosmetics. Players can invest in any three... (per devs) with threshold bonuses, for example doubling a node effect at five points ([Wccftech Q&A](https://wccftech.com/last-epoch-qa-on-runemaster-class-1-0-launch-and-advantages-over-diablo-iv/)). Runemaster: generates runes when casting and combines them into invocations (same).
- Two tree layers (recall): a class/mastery passive tree plus a per-skill tree for each equipped skill; devs say they want to shift some power from passives to gear ([Zizaran Q&A](https://forum.lastepoch.com/t/multiplayer-dev-q-a-with-zizaran-transcribed/50339)).
- Respec is intentionally forgiving, contrasted with Path of Exile; support builds should arise from choices and layered systems, not a dedicated support class ([Q&A](https://forum.lastepoch.com/t/multiplayer-dev-q-a-with-zizaran-transcribed/50339)).
- Rogue has the fewest skills; the team says utility variety is lacking ([Q&A](https://forum.lastepoch.com/t/multiplayer-dev-q-a-with-zizaran-transcribed/50339)).
- Offline play has no trading; "PvE first" balancing ([Wccftech](https://wccftech.com/last-epoch-qa-on-runemaster-class-1-0-launch-and-advantages-over-diablo-iv/)).

## Progression and balancing
- Forging Potential (FP): each craftable item has a pool set by area level, rarity (Exalted > Rare > Magic > Common) and a random roll; each craft consumes random FP, normally about 1 to 15 (a dev reply says 1 to 20 for an example); crafts always succeed while FP remains, the last craft always succeeds, 0 FP ends crafting ([0.8.4 post](https://forum.lastepoch.com/t/crafting-changes-coming-to-eternal-legends-update-0-8-4/45597/1); [Maxroll](https://maxroll.gg/last-epoch/resources/beginner-crafting-guide)).
- Why FP replaced instability/fracture: small compounding failure chances felt unintuitive; high success felt owed; bad mods were worse than empty slots so players preferred magic bases; glyphs were pure math. Devs kept some unpredictability because fully predictable crafting "can feel flat" ([0.8.4 post](https://forum.lastepoch.com/t/crafting-changes-coming-to-eternal-legends-update-0-8-4/45597/1)).
- Affix tiers T1 to T8; shards of the matching stat needed, one extra shard per tier; Critical Success makes a craft free and upgrades a random affix below T5; Glyph of Hope gives a 25% chance of 0 FP; Rune of Shattering returns 1 to N shards (N = affix count); Rune of Removal returns shards equal to the tier ([Maxroll](https://maxroll.gg/last-epoch/resources/beginner-crafting-guide)).
- Defenses (Maxroll, [Defenses Explained](https://maxroll.gg/last-epoch/resources/defenses-explained)): resistance cap 75%; enemy penetration is 1% per enemy level up to 75% at level 75, applied after the cap; armor caps 85% physical and 59.5% other, not vs DoT; endurance 20% baseline to 60% max, applies below a threshold of 20% max HP; dodge and block cap 85%; crits do double damage; layers multiply (example 100 x 0.5 x 0.65 x 0.75 = 24.375).
- Dev reasoning for the defense rework: uncapped resistance was punishing (25% below cap meant 100% more damage), stat gains must feel like improvements, armor now scales with area level; health per level 6 to 8; protection shred became resistance shred (5% normal, 2% bosses and players, up to 20 stacks) ([Overhauling Defenses](https://forum.lastepoch.com/t/overhauling-defenses-in-last-epoch/25081/1)).
- Corruption: difficulty scale; empowered timelines start at 100 corruption equal to old empowerment (50% more monster health/damage, 50% more rarity and XP); raises zone level in non-empowered timelines, rarity in empowered ([Monolith overhaul](https://forum.lastepoch.com/t/monolith-overhaul/37245/1)).
- Loot: individual loot per player, no party drop bonus, magic find not a gear stat; opting out of trade gives a drop boost; Merchants Guild trading is optional ([Q&A](https://forum.lastepoch.com/t/multiplayer-dev-q-a-with-zizaran-transcribed/50339); [PC Gamer](https://pcgamer.com/last-epoch-review)). Loot filter can target specific affixes; 1.1 added multiple affix conditions per rule (search snippet, [Maxroll patch notes](https://maxroll.gg/last-epoch/news/1-1-patch-notes)).
- Balance philosophy: "perfect imbalance", small continuous tuning; nerf an outlier rather than buff many; avoid mandatory sets ([Q&A](https://forum.lastepoch.com/t/multiplayer-dev-q-a-with-zizaran-transcribed/50339)).

## Story and quest design
- Gameplay first: "Above all, the gameplay that fans of the genre love takes precedence"; story is cut to ARPG pace; a five-mini-chapter mastery-class quest sequence was dropped for not fitting fast combat and groups ([World of Last Epoch](https://forum.lastepoch.com/t/world-of-last-epoch-creating-the-universe/74801)).
- Story work starts from a design goal ("a pinnacle boss"), then asks who/why/how to show; the Forgotten Knight guide has new dialogue at each faction rank, showing her arc ([same](https://forum.lastepoch.com/t/world-of-last-epoch-creating-the-universe/74801)).
- Timeline conquest in the Monolith can change which later timelines are available (choice and consequence at a light level) ([Monolith post](https://forum.lastepoch.com/t/end-game-system-update-monolith-of-fate/21650)).

## Enemy and opponent intelligence
- Tiers: normal, magic, rare, champion; champions carry a type-specific modifier and drop a matching Sealed affix (14 types such as Abyssal, Meteor, Portal, Whirlpool), visible before the kill, red glow plus minimap icon ([Maxroll champions](https://maxroll.gg/last-epoch/resources/champions)).
- Party scaling raises enemy health not damage, so a squishy joiner is not instantly overwhelmed; regular enemies should be worth engaging, target pace "near 5" where Diablo 3 is 10 and Grim Dawn is 1 ([Q&A](https://forum.lastepoch.com/t/multiplayer-dev-q-a-with-zizaran-transcribed/50339)).
- Shade of Orobyss: randomised boss with 30 unique skills and over 4,000 permutations; defeating it resets the web and adds corruption ([Monolith overhaul](https://forum.lastepoch.com/t/monolith-overhaul/37245/1)). Patrolling rares must be intercepted.
- Behaviour trees and telegraph timings: not found.

## Feel
- PC Gamer's main criticism: enemies react weakly ("no oomph or impact"), player damage is unclear so deaths surprise, camera obstruction and no see-through highlighting ([PC Gamer](https://pcgamer.com/last-epoch-review)).
- Positioning: between Diablo (too simple) and PoE (too complicated) (same).

## Primitives to steal
- **Forging Potential budget.** Rule: each item has a hidden FP pool (about 1 to 15 per craft); crafts succeed until it is empty; last craft always succeeds. Why: bounded, readable crafting without destructive failure. Avoid when you want crafting to be a gamble sink.
- **Shards plus tiers.** Rule: affix tier N costs N shards of that stat; removal refunds the tier in shards. Why: nothing is wasted, deterministic aim. Avoid when onboarding must stay minimal.
- **Defense layer multiplication with capped resist and level-scaled penetration.** Rule: cap 75%, penetrate 1% per enemy level, layers multiply. Why: avoids stack-to-immunity, makes late resist meaningful. Avoid when the game has few damage types.
- **Echo web with deterministic quest bar.** Rule: pick between risk-reward nodes; any node advances a progress bar to the quest node; no reset on completion. Why: stops players skipping the story node. Avoid when content count per run is tiny.
- **Opt-out boost.** Rule: players who decline trade get a drop boost. Why: self-play viability. Avoid when you have no trade at all.
- **Party scaling on health only.** Rule: enemy health scales with party size, damage does not. Why: low-defense players survive. Avoid in games with one-shot mechanics.

## What the designers said
- Devs: "We have deterministic crafting, which is really important to us" so new players can aim a build without leaning only on RNG ([Wccftech](https://wccftech.com/last-epoch-qa-on-runemaster-class-1-0-launch-and-advantages-over-diablo-iv/)).
- Judd Cobler: enemy health, not damage, scales in parties; respec is deliberately forgiving ([Q&A](https://forum.lastepoch.com/t/multiplayer-dev-q-a-with-zizaran-transcribed/50339)).
- Designers on 0.8.4: players discouraged from stopping at low success chances because failure was destructive, so FP was introduced ([0.8.4 post](https://forum.lastepoch.com/t/crafting-changes-coming-to-eternal-legends-update-0-8-4/45597/1)).

## Sources
- https://forum.lastepoch.com/t/crafting-changes-coming-to-eternal-legends-update-0-8-4/45597/1
- https://maxroll.gg/last-epoch/resources/beginner-crafting-guide
- https://maxroll.gg/last-epoch/resources/defenses-explained
- https://maxroll.gg/last-epoch/resources/champions
- https://forum.lastepoch.com/t/overhauling-defenses-in-last-epoch/25081/1
- https://forum.lastepoch.com/t/end-game-system-update-monolith-of-fate/21650
- https://forum.lastepoch.com/t/monolith-overhaul/37245/1
- https://forum.lastepoch.com/t/multiplayer-dev-q-a-with-zizaran-transcribed/50339
- https://forum.lastepoch.com/t/world-of-last-epoch-creating-the-universe/74801
- https://wccftech.com/last-epoch-qa-on-runemaster-class-1-0-launch-and-advantages-over-diablo-iv/
- https://pcgamer.com/last-epoch-review
