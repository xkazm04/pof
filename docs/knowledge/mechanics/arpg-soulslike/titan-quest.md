# Titan Quest (2006, Iron Lore Entertainment)

Evidence note: fandom wikis were blocked; the core numbers come from a 2006 developer interview (GameBanshee), Shacknews, Wikipedia and a Crate Entertainment interview. Damage formulas and drop odds were not found.

## Core loop and session shape
- Diablo-style loop: kill, loot, level, return to town. Sullivan admits the core gameplay is close to Diablo and argues the innovations are setting, class system and editor ([Game Developer](https://www.gamedeveloper.com/design/age-of-titans-brian-sullivan-s-latest-adventures)).
- Three regions act like chapters: Greece, Egypt, then Asia (Silk Road to China), with free return to earlier regions; the main path is straightforward with a quest log pointing to the next objective ([GameBanshee interview](http://www.gamebanshee.com/396r); [Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest)).
- Three difficulty tiers; some bosses only appear at Epic or Legendary; more than 20 bosses overall ([GameBanshee](http://www.gamebanshee.com/396r)). Level-ups per tier and exact scaling: not found.
- Scale: over 80 monster types, 38 staff at peak, base game plus first expansion over 1M units by late 2008, Metacritic PC 77 ([Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest)).

## Abilities and player possibilities
- Eight masteries (Defense, Warfare, Hunting, Rogue, Earth, Storm, Nature, Spirit); a character picks up to two, one, or none, giving 28 pairs (36 named classes counting pure ones) ([GameBanshee](http://www.gamebanshee.com/396r); [Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest)). The second is unlocked later; mastery choice is delayable (a wiki summary seen through search; fandom page itself not read).
- Each mastery has 20 skills organised in "families": a base skill plus modifier skills that change cost, speed, damage or effect; higher tiers add modifiers so early picks stay useful ([Shacknews](https://www.shacknews.com/article/41928/titan-quest-interview)).
- Cross-mastery synergy is the design hook: Earth Enchantment grants fire damage to party weapons and stacks on top of weapon damage, scaling with how many targets a dual-wield Warfare skill hits ([Shacknews](https://www.shacknews.com/article/41928/titan-quest-interview)).
- Attributes: Intelligence (elemental skill damage, staff damage, energy recharge), Dexterity (attack/defense rating, crit), energy pool ([Shacknews](https://www.shacknews.com/article/41928/titan-quest-interview)).
- Pets are skill families; they earn XP, can be buffed, healed and commanded by click or left on AI ([Shacknews](https://www.shacknews.com/article/41928/titan-quest-interview)).
- Resource: mastery abilities cost energy that regenerates or comes from drinks; active skills have cooldown meters ([Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest)).
- Respec exists via Mystic NPCs for a fee ([Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest); [Shacknews](https://www.shacknews.com/article/41928/titan-quest-interview)).
- Titan Quest 2 keeps two-mastery classes, starts early access with 3 masteries, a 10-skill hotbar, and "global mechanics" per mastery that interact with specific partner masteries; skills take modifiers (Fissure + Lava, Leap + Seismic) ([PCGamesN](https://www.pcgamesn.com/titan-quest-2/masteries-class-system)).

## Progression and balancing
- Items: over 1,000 models, about 800 hand-named uniques, a randomised affix system on base equipment, all loot randomised; gear is themed by region, monster type and archetype ([GameBanshee](http://www.gamebanshee.com/396r); [Shacknews](https://www.shacknews.com/article/41928/titan-quest-interview)).
- Charms: five monster shards combine into one charm with a bonus attribute. Relics: rarer, from high-level chests, some monsters and quests, stronger. An item takes one charm or relic and application is permanent, which makes it a commitment choice ([GameBanshee](http://www.gamebanshee.com/396r)).
- Equipment trade-offs: armor value vs stat bonuses; swap gear to meet attribute requirements vs investing points to suit a weapon's damage type; epic items may convert damage to health ([Shacknews](https://www.shacknews.com/article/41928/titan-quest-interview)).
- No encumbrance; space expands through earned tabbed bags, no static stash; stable merchant prices within a session; secure trade screen ([GameBanshee](http://www.gamebanshee.com/396r)). Critics still flagged inventory problems and low difficulty ([Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest)).
- Skill points per level: 3 per level-up (recall from a wiki snippet; sources conflict, not verified). Attribute points per level: not found.

## Story and quest design
- Myth tour: Telkines break the Olympus link to free Titans; player pursues each across regions, arrives too late to stop Typhon's release but defeats him; Zeus declares humanity can live without Olympus ([Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest)). Script by Randall Wallace.
- Side quests keep details vague so players investigate; storytellers deliver myths and history ([GameBanshee](http://www.gamebanshee.com/396r)).
- Enemies from regional mythologies, inspired by Ray Harryhausen stop-motion ([Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest)). Critics called the story weak and structure repetitive.
- Expansions add Underworld, Norse, Atlantis and China sun-spirit arcs.

## Enemy and opponent intelligence
- Each monster's AI uses roughly 30 variables; monsters group to respond to attacks on allies; ranged monsters keep distance; buffers and healers support; behaviours are not scripted ([GameBanshee](http://www.gamebanshee.com/396r)).
- Monsters use the equipment they spawn with and most of the player's skills ([Shacknews](https://www.shacknews.com/article/41928/titan-quest-interview)).
- Tiers: normal, variants, champions, heroes, bosses; the demo Centaur boss summons minions and traps; boss AI is richer ([GameBanshee](http://www.gamebanshee.com/396r)).

## Feel
- Arthur Bruno (ex-Iron Lore, Crate) said he was never satisfied with Titan Quest combat; the studio did not allow the hit and death effects that give fights impact, and Grim Dawn added hit visuals, blood, death animations and sound ([PC Games interview](https://www.pcgames.de/Grim-Dawn-Spiel-4709/Specials/Grim-Dawn-Interview-mit-Indie-Studio-Crate-Entertainment-1065741/)).
- Score built from stingers rather than loops, unusual in 2006 ([Wikipedia](https://en.wikipedia.org/wiki/Titan_Quest)).
- Camera/click responsiveness: not found.

## Primitives to steal
- **Pick-two mastery pairing.** Rule: N small trees (8), choose any 2; 28 pairs from 8 trees x 20 skills. Why: huge build space from small authored content, and hybrids get an auto-generated class name. Avoid when balance testing cannot cover pair interactions.
- **Skill family with modifiers.** Rule: base skill plus unlockable modifier skills at higher tiers. Why: early picks stay relevant, reducing dead investment. Avoid for games with few skills.
- **Shard-to-charm collection.** Rule: 5 common shards combine to one charm; one charm or relic per item, permanent. Why: turns trash drops into a goal and an irreversible choice. Avoid if permanence frustrates new players without respec.
- **Respec-for-a-fee Mystic.** Rule: points can be reallocated for gold. Why: encourages experimentation. Avoid when scarcity of choice is the point.
- **Many-variable monster AI.** Rule: roughly 30 tunable variables per monster, group response, role split (ranged keeps distance, support heals). Why: emergent packs without scripts. Avoid when readability for telegraphed fights matters most.
- **Tabbed bags instead of weight.** Rule: no encumbrance, earn bag tabs. Why: removes weight bookkeeping but keeps a space limit.

## What the designers said
- Sullivan: the team aimed for accessibility for casual players while keeping depth for hardcore players, as with Age of Empires ([Game Developer](https://www.gamedeveloper.com/design/age-of-titans-brian-sullivan-s-latest-adventures)).
- Sullivan: creating your own class by choosing two mini-classes lets you match a play style, such as a warrior who throws fireballs ([GameSpot Q&A, via search snippet; page blocked](https://www.gamespot.com/articles/titan-quest-qanda/1100-6129210/)).
- Arthur Bruno: the dual-class system is the most important part of Titan Quest; players loved picking two classes, investing points and choosing talents ([PC Games](https://www.pcgames.de/Grim-Dawn-Spiel-4709/Specials/Grim-Dawn-Interview-mit-Indie-Studio-Crate-Entertainment-1065741/)).

## Sources
- http://www.gamebanshee.com/396r
- https://www.shacknews.com/article/41928/titan-quest-interview
- https://en.wikipedia.org/wiki/Titan_Quest
- https://www.gamedeveloper.com/design/age-of-titans-brian-sullivan-s-latest-adventures
- https://www.pcgames.de/Grim-Dawn-Spiel-4709/Specials/Grim-Dawn-Interview-mit-Indie-Studio-Crate-Entertainment-1065741/
- https://www.pcgamesn.com/titan-quest-2/masteries-class-system
